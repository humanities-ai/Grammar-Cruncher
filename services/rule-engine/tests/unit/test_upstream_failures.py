"""R6 and R15 for the three upstreams (plan.md, T1.2 and T4.1; requirements.md R6, decision 7).

- A named failure (httpx transport or status error, an Anthropic SDK error, JSON decode, a body of
  the wrong shape) keeps its degraded shape, now with a fixed code (T4.1):
  `translate_unavailable`, `examples_unavailable`, `wiktionary_unavailable`.
- No exception text reaches a response: a sentinel placed in a named failure's message (or in the
  upstream's error body) appears in no body (T4.1).
- Anything else is FastAPI's generic 500, with no exception text in the body.
- Two traps are shape failures, so they degrade: a Wiktionary answer with no page, and a Claude
  answer whose first block isn't text.

Every upstream is faked (tests/unit/conftest.py). Keys and texts are synthetic.
"""


import anthropic
import httpx
import pytest
from fakes import (
    claude_message,
    claude_request,
    claude_response,
    examples_text_block,
    text_block,
    tool_use_block,
)

SENTINEL = "sentinel-7f3a-unnamed-failure"
# Placed in named failures' messages and upstream error bodies; R6 keeps it out of every response.
NAMED_SENTINEL = "sentinel-c41e-named-failure-text"
DEEPL_KEY = "synthetic-deepl-key:fx"
CLAUDE_KEY = "synthetic-anthropic-key"
TEXT = "Das Kind spielt"
VERB = "spielt"  # the fake nlp tags it VERB, lemma "spielen"
GENERIC_500 = "Internal Server Error"

SYNTHETIC_WIKITEXT = """== spielen ({{Sprache|Deutsch}}) ==
{{Deutsch Verb Übersicht
|Präsens_ich=spiele
|Präsens_du=spielst
|Präsens_er, sie, es=spielt
|Präteritum_ich=spielte
|Partizip II=gespielt
|Hilfsverb=haben
}}
"""


def connect_error(request):
    return httpx.ConnectError(
        f"synthetic connect failure {NAMED_SENTINEL}", request=request
    )


# Outside both named tuples. AttributeError is here on purpose: the non-text-block trap must be a
# `type` check, not a wider catch (plan.md, "Both checks are explicit code").
UNNAMED = [RuntimeError, AttributeError]
UNNAMED_IDS = [e.__name__ for e in UNNAMED]


def assert_generic_500(resp):
    assert resp.status_code == 500, (
        f"expected the generic 500, got {resp.status_code}: {resp.text}"
    )
    assert resp.text == GENERIC_500
    assert SENTINEL not in resp.text


# ── DeepL: /translate ────────────────────────────────────────────────────────


@pytest.fixture
def translate(monkeypatch, rule_engine, fake_http):
    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_KEY)

    def call():
        with rule_engine() as client:
            resp = client.get("/translate", params={"text": TEXT})
        assert [r.url.path for r in fake_http.requests] == ["/v2/translate"]
        return resp

    return call


def assert_translate_degraded(resp):
    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == {"translation", "error"}
    assert body["translation"] is None
    assert body["error"] == "translate_unavailable"  # R6's fixed code (T4.1)
    assert NAMED_SENTINEL not in resp.text


def test_translate_control_success(translate, fake_http):
    fake_http.respond(json={"translations": [{"text": "The child plays"}]})
    resp = translate()
    assert resp.status_code == 200
    assert resp.json() == {"translation": "The child plays", "error": None}


def test_translate_transport_error_degrades(translate, fake_http):
    fake_http.fail(connect_error)
    assert_translate_degraded(translate())


@pytest.mark.parametrize("status", [403, 456, 503])
def test_translate_status_error_degrades(translate, fake_http, status):
    fake_http.respond(status, json={"message": "synthetic upstream refusal"})
    assert_translate_degraded(translate())


def test_translate_status_error_degrades_even_with_a_success_shaped_body(
    translate, fake_http
):
    """A status error is a named failure on its own (R6), not only when the body is wrong."""
    fake_http.respond(
        503, json={"translations": [{"text": "synthetic, from an error page"}]}
    )
    assert_translate_degraded(translate())


def test_translate_non_json_body_degrades(translate, fake_http):
    fake_http.respond(text="<html>synthetic, not json</html>")
    assert_translate_degraded(translate())


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"translations": []},
        {"translations": None},
        {"translations": [{}]},
    ],
    ids=["no-translations", "empty-list", "null", "no-text"],
)
def test_translate_wrong_shape_degrades(translate, fake_http, body):
    fake_http.respond(json=body)
    assert_translate_degraded(translate())


@pytest.mark.parametrize("exc_type", UNNAMED, ids=UNNAMED_IDS)
def test_translate_unnamed_failure_is_generic_500(translate, fake_http, exc_type):
    fake_http.fail(lambda request: exc_type(SENTINEL))
    assert_generic_500(translate())


# ── Wiktionary: /paradigm, verb path ─────────────────────────────────────────


@pytest.fixture
def verb_paradigm(rule_engine, fake_http):
    def call():
        with rule_engine() as client:
            resp = client.get("/paradigm", params={"spelling": VERB})
        assert [r.url.host for r in fake_http.requests] == ["de.wiktionary.org"]
        return resp

    return call


def wiki_pages(pages):
    return {"query": {"pages": pages}}


def assert_wiktionary_degraded(resp):
    assert resp.status_code == 200
    assert resp.json() == {"error": "wiktionary_unavailable"}
    assert NAMED_SENTINEL not in resp.text


GOOD_PAGE = {
    "title": "spielen",
    "revisions": [{"slots": {"main": {"*": SYNTHETIC_WIKITEXT}}}],
}


def test_wiktionary_control_success(verb_paradigm, fake_http):
    fake_http.respond(json=wiki_pages({"4242": GOOD_PAGE}))
    resp = verb_paradigm()
    assert resp.status_code == 200
    body = resp.json()
    assert body["type"] == "verb"
    assert body["lemma"] == "spielen"


def test_wiktionary_transport_error_degrades(verb_paradigm, fake_http):
    fake_http.fail(connect_error)
    assert_wiktionary_degraded(verb_paradigm())


@pytest.mark.parametrize("status", [403, 429, 503])
def test_wiktionary_status_error_degrades(verb_paradigm, fake_http, status):
    fake_http.respond(status, text="synthetic upstream refusal")
    assert_wiktionary_degraded(verb_paradigm())


def test_wiktionary_status_error_degrades_even_with_a_page_in_the_body(
    verb_paradigm, fake_http
):
    """A status error is a named failure on its own (R6), not only when the body is wrong."""
    fake_http.respond(503, json=wiki_pages({"4242": GOOD_PAGE}))
    assert_wiktionary_degraded(verb_paradigm())


def test_wiktionary_non_json_body_degrades(verb_paradigm, fake_http):
    fake_http.respond(text="<html>synthetic, not json</html>")
    assert_wiktionary_degraded(verb_paradigm())


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"query": None},
        {"query": {}},
        wiki_pages({"-1": {"title": "spielen", "missing": ""}}),
        wiki_pages({"4242": {"title": "spielen", "revisions": []}}),
    ],
    ids=["no-query", "null-query", "no-pages", "no-revisions", "empty-revisions"],
)
def test_wiktionary_wrong_shape_degrades(verb_paradigm, fake_http, body):
    fake_http.respond(json=body)
    assert_wiktionary_degraded(verb_paradigm())


def test_wiktionary_no_page_trap_degrades(verb_paradigm, fake_http):
    """`next(iter({}.values()))` raises StopIteration, which a coroutine turns into a
    RuntimeError: a 500 unless the code treats "no page" as a shape failure (plan.md, traps)."""
    fake_http.respond(json=wiki_pages({}))
    assert_wiktionary_degraded(verb_paradigm())


@pytest.mark.parametrize("exc_type", UNNAMED, ids=UNNAMED_IDS)
def test_wiktionary_unnamed_failure_is_generic_500(verb_paradigm, fake_http, exc_type):
    fake_http.fail(lambda request: exc_type(SENTINEL))
    assert_generic_500(verb_paradigm())


# ── Claude: /examples ────────────────────────────────────────────────────────


@pytest.fixture
def examples(monkeypatch, rule_engine, fake_claude):
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)

    def call():
        with rule_engine() as client:
            resp = client.get("/examples", params={"text": TEXT})
        assert len(fake_claude.calls) == 1
        return resp

    return call


def assert_examples_degraded(resp):
    assert resp.status_code == 200
    body = resp.json()
    assert body["examples"] == []
    assert body["query"] == TEXT
    assert set(body) == {"examples", "query", "error"}
    assert body["error"] == "examples_unavailable"  # R6's fixed code (T4.1)
    assert NAMED_SENTINEL not in resp.text


def test_examples_control_success(examples, fake_claude):
    pairs = [
        {"de": f"{TEXT} heute {i}.", "en": f"The child plays today {i}."}
        for i in range(3)
    ]
    fake_claude.reply(claude_message(examples_text_block(pairs)))
    resp = examples()
    assert resp.status_code == 200
    assert resp.json() == {"examples": pairs, "query": TEXT}


@pytest.mark.parametrize(
    "make_exc",
    [
        lambda: anthropic.APIConnectionError(request=claude_request()),
        lambda: anthropic.APITimeoutError(request=claude_request()),
        lambda: anthropic.APIStatusError(
            "synthetic overloaded", response=claude_response(529), body=None
        ),
        lambda: anthropic.RateLimitError(
            "synthetic rate limit", response=claude_response(429), body=None
        ),
    ],
    ids=["connection", "timeout", "status-529", "rate-limit-429"],
)
def test_examples_sdk_error_degrades(examples, fake_claude, make_exc):
    fake_claude.fail(make_exc())
    assert_examples_degraded(examples())


@pytest.mark.parametrize(
    "text",
    [
        "Hier sind drei Beispiele.",
        '{"de": "Das Kind spielt.", "en": "The child plays."}',
        '"Das Kind spielt."',
        "```json\nnot json\n```",
    ],
    ids=["not-json", "json-object", "json-string", "fenced-not-json"],
)
def test_examples_text_that_is_not_a_json_list_degrades(examples, fake_claude, text):
    fake_claude.reply(claude_message(text_block(text)))
    assert_examples_degraded(examples())


def test_examples_empty_content_degrades(examples, fake_claude):
    fake_claude.reply(claude_message())
    assert_examples_degraded(examples())


def test_examples_non_text_first_block_trap_degrades(examples, fake_claude):
    """`content[0].text` raises AttributeError on a tool_use block. The code must check the
    block's type, not catch AttributeError, and degrade (plan.md, traps)."""
    pairs = [{"de": f"{TEXT}.", "en": "The child plays."}] * 3
    fake_claude.reply(claude_message(tool_use_block(), examples_text_block(pairs)))
    assert_examples_degraded(examples())


@pytest.mark.parametrize("exc_type", UNNAMED, ids=UNNAMED_IDS)
def test_examples_unnamed_failure_is_generic_500(examples, fake_claude, exc_type):
    fake_claude.fail(exc_type(SENTINEL))
    assert_generic_500(examples())


# ── R6: no exception text in any failure body (T4.1) ─────────────────────────
#
# Each case puts NAMED_SENTINEL where a careless handler would copy it into the response: the
# exception's message, or the upstream's error body. The assert_*_degraded helpers check the fixed
# code and that the sentinel is absent.


def read_timeout(request):
    return httpx.ReadTimeout(
        f"synthetic read timeout {NAMED_SENTINEL}", request=request
    )


HTTP_SENTINEL_CASES = [
    pytest.param(lambda h: h.fail(connect_error), id="connect-error"),
    pytest.param(lambda h: h.fail(read_timeout), id="read-timeout"),
    pytest.param(
        lambda h: h.respond(503, json={"message": NAMED_SENTINEL}), id="status-503-body"
    ),
    pytest.param(
        lambda h: h.respond(text=f"<html>{NAMED_SENTINEL}</html>"), id="non-json-body"
    ),
    pytest.param(
        lambda h: h.respond(json={"message": NAMED_SENTINEL}), id="wrong-shape-body"
    ),
]


@pytest.mark.parametrize("arrange", HTTP_SENTINEL_CASES)
def test_translate_failure_body_carries_no_exception_text(
    translate, fake_http, arrange
):
    arrange(fake_http)
    assert_translate_degraded(translate())


@pytest.mark.parametrize("arrange", HTTP_SENTINEL_CASES)
def test_wiktionary_failure_body_carries_no_exception_text(
    verb_paradigm, fake_http, arrange
):
    arrange(fake_http)
    assert_wiktionary_degraded(verb_paradigm())


@pytest.mark.parametrize(
    "make_result",
    [
        lambda: anthropic.APIConnectionError(
            message=NAMED_SENTINEL, request=claude_request()
        ),
        lambda: anthropic.APIStatusError(
            NAMED_SENTINEL,
            response=claude_response(529),
            body={"error": NAMED_SENTINEL},
        ),
        lambda: anthropic.RateLimitError(
            NAMED_SENTINEL,
            response=claude_response(429),
            body={"error": NAMED_SENTINEL},
        ),
        lambda: claude_message(text_block(f"not json {NAMED_SENTINEL}")),
    ],
    ids=["connection", "status-529", "rate-limit-429", "non-json-text"],
)
def test_examples_failure_body_carries_no_exception_text(
    examples, fake_claude, make_result
):
    result = make_result()
    if isinstance(result, BaseException):
        fake_claude.fail(result)
    else:
        fake_claude.reply(result)
    assert_examples_degraded(examples())
