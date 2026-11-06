"""R7: no student text in logs; one JSON line per upstream failure (plan.md T4.1 and "Interfaces").

- The root logger is captured at DEBUG over success and failure paths of all four routes. A unique
  sentinel in the query (and so in the lemma, which the Wiktionary URL carries) appears in no
  record: not its message, args, extras or exception. httpx logs every request URL at INFO, so
  this covers the outbound Wiktionary URL too.
- Each named upstream failure writes exactly one record on logger `rules.upstream`. Its message is
  a JSON object with exactly `time`, `endpoint`, `upstream`, `error`; `error` is the exception's
  class name (`type(exc).__name__`) and no exception text appears in it.
- A successful request writes no `rules.upstream` record, and nothing at INFO or above.
- `log_upstream_failure(endpoint, upstream, exc)` itself, called directly.
- After lifespan startup the `uvicorn.access` logger is off (it would log query strings), and
  `scripts/dev.sh` starts the Rule Engine with `--no-access-log`.

Records from the test's own HTTP client are left out: TestClient is an httpx-style client (on this
stack, `httpx2`), and it logs its own `GET http://testserver/...` request line. In production the
inbound request never passes through that client. Only that exact line is excluded; the server's
outbound `httpx` lines are kept. Every upstream is faked (tests/unit/conftest.py) and every string
is synthetic.
"""

import importlib
import json
import logging
import re
from pathlib import Path

import anthropic
import httpx
import pytest
from fakes import (
    FakeMorph,
    FakeToken,
    claude_message,
    claude_request,
    claude_response,
    examples_text_block,
    text_block,
    tool_use_block,
)
from fastapi.testclient import TestClient

QUERY_SENTINEL = "Qzxlogsentinel"
EXC_SENTINEL = "sentinel-9b2d-exception-text"
SPELLING = f"{QUERY_SENTINEL}wort"
LEMMA = f"{QUERY_SENTINEL.lower()}spielen"
TEXT = f"Das {QUERY_SENTINEL} spielt"
DEEPL_KEY = "synthetic-deepl-key:fx"
CLAUDE_KEY = "synthetic-anthropic-key"
FAILURE_KEYS = {"time", "endpoint", "upstream", "error"}
IDENTIFIER = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
REPO_ROOT = Path(__file__).resolve().parents[4]
TEST_CLIENT_LOGGERS = ("httpx", "httpx2")
TEST_CLIENT_REQUEST_LINE = "HTTP Request: GET http://testserver/"

WIKITEXT = f"""== {LEMMA} ({{{{Sprache|Deutsch}}}}) ==
{{{{Deutsch Verb Übersicht
|Präsens_ich={QUERY_SENTINEL.lower()}spiele
|Präsens_du={QUERY_SENTINEL.lower()}spielst
|Präsens_er, sie, es={QUERY_SENTINEL.lower()}spielt
|Präteritum_ich={QUERY_SENTINEL.lower()}spielte
|Partizip II=ge{QUERY_SENTINEL.lower()}spielt
|Hilfsverb=haben
}}}}
"""
WIKI_OK = {
    "query": {
        "pages": {
            "4242": {
                "title": LEMMA,
                "revisions": [{"slots": {"main": {"*": WIKITEXT}}}],
            }
        }
    }
}
PAIRS = [{"de": f"{TEXT} heute {i}.", "en": f"Synthetic {i}."} for i in range(3)]


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


@pytest.fixture(autouse=True)
def _restore_logger_state():
    """Logger levels and `disabled` are process-global; put back what the app changes."""
    names = ["uvicorn.access", "httpx", "httpcore", "httpx2", "rules.upstream"]
    saved = {
        n: (logging.getLogger(n).level, logging.getLogger(n).disabled) for n in names
    }
    yield
    for name, (level, disabled) in saved.items():
        logger = logging.getLogger(name)
        logger.setLevel(level)
        logger.disabled = disabled


@pytest.fixture
def client(fake_nlp, fake_nouns):
    """`with client() as c:` over `create_app(Settings.from_env(keys), ...)`, every dependency
    injected (the seam's recording httpx client and fake Anthropic client)."""
    fake_nlp.analyses[SPELLING] = [
        FakeToken(SPELLING, LEMMA, "VERB", FakeMorph({"Tense": "Pres", "Person": "3"}))
    ]

    def _client():
        settings = importlib.import_module("rules.settings").Settings.from_env(
            {"DEEPL_API_KEY": DEEPL_KEY, "ANTHROPIC_API_KEY": CLAUDE_KEY}
        )
        app = importlib.import_module("rules.app").create_app(
            settings,
            nlp=fake_nlp,
            nouns=fake_nouns,
            http=httpx.AsyncClient(timeout=8.0),
            claude=anthropic.AsyncAnthropic(api_key=CLAUDE_KEY),
        )
        return TestClient(app, raise_server_exceptions=False)

    return _client


def server_records(caplog) -> list[logging.LogRecord]:
    """Every captured record except the test client's own request line."""
    return [
        r
        for r in caplog.records
        if not (
            r.name in TEST_CLIENT_LOGGERS
            and r.getMessage().startswith(TEST_CLIENT_REQUEST_LINE)
        )
    ]


def haystack(record: logging.LogRecord) -> str:
    """Everything a handler could write for this record: message, args, extras, exception."""
    parts = [record.getMessage(), repr(record.args), repr(vars(record))]
    if record.exc_info:
        parts.append(logging.Formatter().formatException(record.exc_info))
    if record.exc_text:
        parts.append(record.exc_text)
    if record.stack_info:
        parts.append(record.stack_info)
    return "\n".join(parts)


def run(caplog, client, route, params):
    caplog.set_level(logging.DEBUG)
    with client() as c:
        caplog.clear()  # startup records are not per-request
        resp = c.get(route, params=params)
    return resp, server_records(caplog)


def assert_no_query_text(records):
    leaks = [
        (r.name, r.getMessage())
        for r in records
        if QUERY_SENTINEL.lower() in haystack(r).lower()
    ]
    assert not leaks, f"query text reached the log: {leaks}"


def upstream_records(records):
    return [r for r in records if r.name == "rules.upstream"]


# ── scenarios ────────────────────────────────────────────────────────────────


def connect_error(request):
    return httpx.ConnectError(
        f"synthetic connect failure {EXC_SENTINEL}", request=request
    )


def arrange_http(fake_http, how):
    if how == "ok-wiktionary":
        fake_http.respond(json=WIKI_OK)
    elif how == "ok-deepl":
        fake_http.respond(json={"translations": [{"text": "synthetic translation"}]})
    elif how == "connect":
        fake_http.fail(connect_error)
    elif how == "status-503":
        fake_http.respond(503, json={"message": EXC_SENTINEL})
    elif how == "non-json":
        fake_http.respond(text=f"<html>{EXC_SENTINEL}</html>")
    elif how == "wrong-shape":
        fake_http.respond(json={"message": EXC_SENTINEL})
    elif how == "no-page":
        fake_http.respond(json={"query": {"pages": {}}})
    else:
        raise AssertionError(how)


SUCCESS_CASES = [
    pytest.param("/word-info", {"spelling": SPELLING}, None, id="word-info"),
    pytest.param(
        "/paradigm", {"spelling": SPELLING}, "ok-wiktionary", id="paradigm-verb"
    ),
    pytest.param("/translate", {"text": TEXT}, "ok-deepl", id="translate"),
    pytest.param("/examples", {"text": TEXT}, "ok-claude", id="examples"),
]


@pytest.mark.parametrize(("route", "params", "how"), SUCCESS_CASES)
def test_success_logs_no_query_text_and_nothing_per_request(
    caplog, client, fake_http, fake_claude, route, params, how
):
    if how == "ok-claude":
        fake_claude.reply(claude_message(examples_text_block(PAIRS)))
    elif how is not None:
        arrange_http(fake_http, how)
    resp, records = run(caplog, client, route, params)
    assert resp.status_code == 200, resp.text
    assert "error" not in resp.json() or resp.json()["error"] is None
    assert_no_query_text(records)
    assert upstream_records(records) == [], "a success wrote a rules.upstream record"
    loud = [
        (r.name, r.levelname, r.getMessage())
        for r in records
        if r.levelno >= logging.INFO
    ]
    assert loud == [], f"a successful request logged at INFO or above: {loud}"


# (route, params, endpoint, upstreams, arrange, exact error class or None for "a class name")
HTTP_FAILURE_CASES = [
    (
        "/paradigm",
        {"spelling": SPELLING},
        "paradigm",
        "wiktionary",
        "connect",
        "ConnectError",
    ),
    (
        "/paradigm",
        {"spelling": SPELLING},
        "paradigm",
        "wiktionary",
        "status-503",
        "HTTPStatusError",
    ),
    ("/paradigm", {"spelling": SPELLING}, "paradigm", "wiktionary", "non-json", None),
    (
        "/paradigm",
        {"spelling": SPELLING},
        "paradigm",
        "wiktionary",
        "wrong-shape",
        None,
    ),
    ("/paradigm", {"spelling": SPELLING}, "paradigm", "wiktionary", "no-page", None),
    ("/translate", {"text": TEXT}, "translate", "deepl", "connect", "ConnectError"),
    (
        "/translate",
        {"text": TEXT},
        "translate",
        "deepl",
        "status-503",
        "HTTPStatusError",
    ),
    ("/translate", {"text": TEXT}, "translate", "deepl", "non-json", None),
    ("/translate", {"text": TEXT}, "translate", "deepl", "wrong-shape", None),
]

CLAUDE_FAILURE_CASES = [
    pytest.param(
        lambda: anthropic.APIConnectionError(
            message=EXC_SENTINEL, request=claude_request()
        ),
        "APIConnectionError",
        id="connection",
    ),
    pytest.param(
        lambda: anthropic.APIStatusError(
            EXC_SENTINEL, response=claude_response(529), body={"error": EXC_SENTINEL}
        ),
        "APIStatusError",
        id="status-529",
    ),
    pytest.param(
        lambda: anthropic.RateLimitError(
            EXC_SENTINEL, response=claude_response(429), body={"error": EXC_SENTINEL}
        ),
        "RateLimitError",
        id="rate-limit-429",
    ),
    pytest.param(
        lambda: claude_message(text_block(f"not json {EXC_SENTINEL}")),
        None,
        id="non-json-text",
    ),
    pytest.param(
        lambda: claude_message(tool_use_block(), examples_text_block(PAIRS)),
        None,
        id="non-text-block",
    ),
]


def assert_one_failure_line(records, endpoint, upstream, error_class):
    assert_no_query_text(records)
    exc_leaks = [
        (r.name, r.getMessage()) for r in records if EXC_SENTINEL in haystack(r)
    ]
    assert not exc_leaks, (
        f"exception or upstream body text reached the log: {exc_leaks}"
    )

    found = upstream_records(records)
    assert len(found) == 1, (
        f"expected exactly one rules.upstream record, got {[r.getMessage() for r in found]}"
    )
    line = json.loads(found[0].getMessage())
    assert isinstance(line, dict)
    assert set(line) == FAILURE_KEYS
    assert line["time"], "time is empty"
    assert isinstance(line["time"], (str, int, float))
    assert (
        isinstance(line["endpoint"], str) and line["endpoint"].lstrip("/") == endpoint
    )
    assert isinstance(line["upstream"], str) and line["upstream"].lower() == upstream
    assert isinstance(line["error"], str) and IDENTIFIER.match(line["error"]), (
        f"error must be the exception's class name, got {line['error']!r}"
    )
    if error_class is not None:
        assert line["error"] == error_class


@pytest.mark.parametrize(
    ("route", "params", "endpoint", "upstream", "how", "error_class"),
    [pytest.param(*case, id=f"{case[2]}-{case[4]}") for case in HTTP_FAILURE_CASES],
)
def test_http_upstream_failure_writes_one_json_line(
    caplog, client, fake_http, route, params, endpoint, upstream, how, error_class
):
    arrange_http(fake_http, how)
    resp, records = run(caplog, client, route, params)
    assert resp.status_code == 200, resp.text
    assert len(fake_http.requests) == 1
    assert_one_failure_line(records, endpoint, upstream, error_class)


@pytest.mark.parametrize(("make_result", "error_class"), CLAUDE_FAILURE_CASES)
def test_claude_failure_writes_one_json_line(
    caplog, client, fake_claude, make_result, error_class
):
    result = make_result()
    if isinstance(result, BaseException):
        fake_claude.fail(result)
    else:
        fake_claude.reply(result)
    resp, records = run(caplog, client, "/examples", {"text": TEXT})
    assert resp.status_code == 200, resp.text
    assert len(fake_claude.calls) == 1
    assert_one_failure_line(records, "examples", "claude", error_class)


# ── log_upstream_failure, directly ───────────────────────────────────────────


def test_log_upstream_failure_writes_exactly_the_four_keys(caplog):
    log_upstream_failure = importlib.import_module(
        "rules.upstreams"
    ).log_upstream_failure
    caplog.set_level(logging.DEBUG)
    exc = httpx.ConnectError(f"synthetic {EXC_SENTINEL}")
    log_upstream_failure("/synthetic-endpoint", "synthetic-upstream", exc)

    found = [r for r in caplog.records if r.name == "rules.upstream"]
    assert len(found) == 1, [r.getMessage() for r in caplog.records]
    assert len(caplog.records) == 1, "log_upstream_failure wrote more than its one line"
    line = json.loads(found[0].getMessage())
    assert set(line) == FAILURE_KEYS
    assert line["endpoint"] == "/synthetic-endpoint"
    assert line["upstream"] == "synthetic-upstream"
    assert line["error"] == "ConnectError"
    assert line["time"]
    assert EXC_SENTINEL not in haystack(found[0])


def test_log_upstream_failure_names_the_concrete_class(caplog):
    log_upstream_failure = importlib.import_module(
        "rules.upstreams"
    ).log_upstream_failure
    caplog.set_level(logging.DEBUG)
    log_upstream_failure("/examples", "claude", KeyError(EXC_SENTINEL))
    (record,) = [r for r in caplog.records if r.name == "rules.upstream"]
    assert json.loads(record.getMessage())["error"] == "KeyError"
    assert EXC_SENTINEL not in haystack(record)


# ── the HTTP client loggers ──────────────────────────────────────────────────

# Each logs every request URL at INFO. httpx and httpcore carry the Wiktionary lemma; anthropic
# 1.3.0 sends through httpx2, which logs the same way. The fake Claude client never reaches httpx2,
# so only this test notices if it drops out of `rules.app.QUIET_LOGGERS`.
CLIENT_LOGGERS = ("httpx", "httpcore", "httpx2")


def test_http_client_loggers_are_quiet_after_create_app(fake_nlp, fake_nouns):
    for name in CLIENT_LOGGERS:
        logging.getLogger(name).setLevel(logging.DEBUG)
        logging.getLogger(name).disabled = False
    settings = importlib.import_module("rules.settings").Settings.from_env({})
    importlib.import_module("rules.app").create_app(
        settings, nlp=fake_nlp, nouns=fake_nouns, http=httpx.AsyncClient(timeout=8.0)
    )
    loud = [
        (name, logging.getLevelName(logging.getLogger(name).getEffectiveLevel()))
        for name in CLIENT_LOGGERS
        if not logging.getLogger(name).disabled
        and logging.getLogger(name).getEffectiveLevel() < logging.WARNING
    ]
    assert loud == [], f"these loggers would write request URLs at INFO: {loud}"


# ── the access log ───────────────────────────────────────────────────────────


def test_uvicorn_access_log_is_off_after_startup(client):
    access = logging.getLogger("uvicorn.access")
    with client():
        assert not access.isEnabledFor(logging.CRITICAL), (
            "uvicorn.access still logs after startup; it would write every query string"
        )


def test_dev_sh_starts_the_rule_engine_without_an_access_log():
    script = (REPO_ROOT / "scripts" / "dev.sh").read_text(encoding="utf-8")
    starts = [line for line in script.splitlines() if "uvicorn main:app" in line]
    assert starts, "scripts/dev.sh no longer starts `uvicorn main:app`"
    for line in starts:
        assert "--no-access-log" in line, (
            f"dev.sh starts uvicorn with an access log: {line.strip()}"
        )
