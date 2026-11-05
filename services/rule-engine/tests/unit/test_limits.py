"""R5: input length limits (plan.md T4.1; requirements.md R5; design.md "Endpoint contracts").

- `spelling` on `/word-info` and `/paradigm` is 1..MAX_SPELLING_LEN (default 100) characters.
- `text` on `/translate` and `/examples` is 1..MAX_TEXT_LEN (default 300) characters.
- At the limit the route works as before. One character over is a 422, and nothing downstream runs:
  no spaCy call, no outbound HTTP request, no Claude call. A stub that is reached fails the test.

The limits come from `Settings` (`MAX_SPELLING_LEN` / `MAX_TEXT_LEN`), so most cases use small
configured limits and one case per route pins the defaults. The 422 body is FastAPI's default;
R5 says nothing about its contents, so these tests pin only the status (see the T4.1 report).
Every upstream is faked (tests/unit/conftest.py) and every string is synthetic.
"""

import importlib
import json

import anthropic
import httpx
import pytest
from fakes import FakeMorph, FakeToken, claude_message, text_block
from fastapi.testclient import TestClient

DEEPL_KEY = "synthetic-deepl-key:fx"
CLAUDE_KEY = "synthetic-anthropic-key"
SMALL_SPELLING = 7
SMALL_TEXT = 11
DEFAULT_SPELLING = 100
DEFAULT_TEXT = 300


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


def make_string(n: int) -> str:
    """A synthetic, whitespace-free string of exactly n characters."""
    base = "Zauberwort"
    return (base * (n // len(base) + 1))[:n]


@pytest.fixture
def stubs(fake_nlp, fake_http, fake_claude):
    """Wire successful answers for strings the test registers; anything else fails the test."""

    def allow_spelling(spelling: str) -> None:
        # ADJ is local on both spelling routes: /paradigm answers "unsupported" with no fetch.
        fake_nlp.analyses[spelling] = [
            FakeToken(spelling, spelling, "ADJ", FakeMorph())
        ]

    def allow_text() -> None:
        fake_http.respond(json={"translations": [{"text": "synthetic translation"}]})
        pairs = [{"de": f"Synthetisch {i}.", "en": f"Synthetic {i}."} for i in range(3)]
        fake_claude.reply(claude_message(text_block(json.dumps(pairs))))

    def assert_untouched() -> None:
        assert fake_nlp.calls == [], f"spaCy ran on over-long input: {fake_nlp.calls!r}"
        assert fake_http.requests == [], (
            "an outbound HTTP request was made for over-long input"
        )
        assert fake_claude.calls == [], "Claude was called for over-long input"

    return allow_spelling, allow_text, assert_untouched


@pytest.fixture
def client_for(fake_nlp, fake_nouns):
    """`with client_for(env) as client:` over `create_app(Settings.from_env(env), ...)` with every
    dependency injected: the seam's recording httpx client and fake Anthropic client."""

    def _client(env):
        settings = importlib.import_module("rules.settings").Settings.from_env(
            {"DEEPL_API_KEY": DEEPL_KEY, "ANTHROPIC_API_KEY": CLAUDE_KEY, **env}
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


SMALL_ENV = {"MAX_SPELLING_LEN": str(SMALL_SPELLING), "MAX_TEXT_LEN": str(SMALL_TEXT)}
SPELLING_ROUTES = ["/word-info", "/paradigm"]
TEXT_ROUTES = ["/translate", "/examples"]
LIMIT_CASES = [
    pytest.param(SMALL_ENV, SMALL_SPELLING, SMALL_TEXT, id="configured"),
    pytest.param({}, DEFAULT_SPELLING, DEFAULT_TEXT, id="defaults"),
]


def assert_ok_shape(route: str, resp) -> None:
    assert resp.status_code == 200, (
        f"{route} at the limit: {resp.status_code} {resp.text}"
    )
    body = resp.json()
    if route == "/word-info":
        assert set(body) == {"spelling", "tokens"}
    elif route == "/paradigm":
        assert body["type"] == "unsupported"
    elif route == "/translate":
        assert body == {"translation": "synthetic translation", "error": None}
    else:
        assert len(body["examples"]) == 3


# ── spelling ─────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("route", SPELLING_ROUTES)
@pytest.mark.parametrize(("env", "spelling_limit", "text_limit"), LIMIT_CASES)
def test_spelling_at_the_limit_is_answered(
    client_for, stubs, route, env, spelling_limit, text_limit
):
    allow_spelling, _, _ = stubs
    spelling = make_string(spelling_limit)
    allow_spelling(spelling)
    with client_for(env) as client:
        resp = client.get(route, params={"spelling": spelling})
    assert_ok_shape(route, resp)


@pytest.mark.parametrize("route", SPELLING_ROUTES)
@pytest.mark.parametrize(("env", "spelling_limit", "text_limit"), LIMIT_CASES)
def test_spelling_one_over_the_limit_is_422_before_any_work(
    client_for, stubs, route, env, spelling_limit, text_limit
):
    _, _, assert_untouched = stubs
    with client_for(env) as client:
        resp = client.get(route, params={"spelling": make_string(spelling_limit + 1)})
    assert resp.status_code == 422, f"{route}: {resp.status_code} {resp.text}"
    assert_untouched()


# ── text ─────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("route", TEXT_ROUTES)
@pytest.mark.parametrize(("env", "spelling_limit", "text_limit"), LIMIT_CASES)
def test_text_at_the_limit_is_answered(
    client_for, stubs, route, env, spelling_limit, text_limit
):
    _, allow_text, _ = stubs
    allow_text()
    with client_for(env) as client:
        resp = client.get(route, params={"text": make_string(text_limit)})
    assert_ok_shape(route, resp)


@pytest.mark.parametrize("route", TEXT_ROUTES)
@pytest.mark.parametrize(("env", "spelling_limit", "text_limit"), LIMIT_CASES)
def test_text_one_over_the_limit_is_422_with_no_outbound_call(
    client_for, stubs, route, env, spelling_limit, text_limit
):
    _, _, assert_untouched = stubs
    with client_for(env) as client:
        resp = client.get(route, params={"text": make_string(text_limit + 1)})
    assert resp.status_code == 422, f"{route}: {resp.status_code} {resp.text}"
    assert_untouched()


# ── the limits are the two settings, not one shared number ───────────────────


def test_text_longer_than_the_spelling_limit_is_still_accepted(client_for, stubs):
    """MAX_SPELLING_LEN must not cap `text`: a text between the two limits is answered."""
    _, allow_text, _ = stubs
    allow_text()
    with client_for(SMALL_ENV) as client:
        resp = client.get(
            "/translate", params={"text": make_string(SMALL_SPELLING + 1)}
        )
    assert_ok_shape("/translate", resp)


# ── wiring: the process environment reaches the limit through main.app ───────


def test_limits_from_the_process_environment(
    monkeypatch, rule_engine, stubs, fake_http
):
    """`uvicorn main:app` builds Settings from os.environ, so MAX_TEXT_LEN set there applies."""
    _, allow_text, assert_untouched = stubs
    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_KEY)
    monkeypatch.setenv("MAX_TEXT_LEN", str(SMALL_TEXT))
    with rule_engine() as client:
        over = client.get("/translate", params={"text": make_string(SMALL_TEXT + 1)})
        assert over.status_code == 422, f"{over.status_code} {over.text}"
        assert_untouched()
        allow_text()
        at = client.get("/translate", params={"text": make_string(SMALL_TEXT)})
    assert_ok_shape("/translate", at)
    assert len(fake_http.requests) == 1
