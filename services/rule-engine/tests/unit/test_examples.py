"""R11: `/examples` asks Claude for schema-bound JSON (plan.md T6.1; requirements.md R11, R6, R7,
R10, R15; design.md "Structured outputs (R11)").

What these tests pin, and where each rule comes from:
- The request carries `output_config={"format": {"type": "json_schema", "schema": ...}}` on
  `messages.create` (design.md names `messages.create`; anthropic 1.3.0's
  `AsyncMessages.create` takes `output_config: OutputConfigParam`, whose `format` is a
  `JSONOutputFormatParam` of `{type: "json_schema", schema}`).
- The schema's root is an object `{examples: [{de, en}]}` with `additionalProperties: false` on
  both objects, and `de`/`en` strings, all required.
- The schema uses only what the API accepts. The structured-outputs docs list array `minItems`
  "only values 0 and 1" as supported and "Array constraints beyond minItems of 0 or 1" as not
  supported, and anthropic 1.3.0's own schema transform (`lib/_parse/_transform.py`) keeps only
  `minItems` 0/1 and moves everything else into the description. So the count of three can't be
  in the schema (plan.md OQ9): the Rule Engine enforces it on the answer.
- `model` comes from settings (R10).
- An answer is used only when `stop_reason` is `end_turn` and the text is raw JSON that matches the
  schema exactly with three pairs. Then the body is `{examples: [{de, en}] x3, query}`, the
  shape `apps/student` reads (`getActions.getExamples` stores `data`; `ConstructSentence.jsx` reads
  `.examples.length`, `.examples.map`, `ex.de`, `ex.en` and `.query`).
- `refusal` and `max_tokens` give `examples_unavailable` even when the text would parse, because
  `stop_reason` is checked before content.
- Wrong count, an extra or missing key, a wrong type, a bare list (today's format), fenced JSON
  (R11 replaces fence stripping) and non-JSON all give `examples_unavailable`.
- Every degraded answer writes exactly one `rules.upstream` record (R7: one line per upstream
  failure), and a success writes none.
- An `anthropic.APIError` subclass gives `examples_unavailable` and one record. No key gives
  `no_key`, no client and no call.

Every upstream is faked (tests/unit/conftest.py). Claude's answers are real `anthropic.types`
objects. All strings are synthetic.
"""

import asyncio
import importlib
import json
import logging

import anthropic
import httpx
import pytest
from anthropic.types import RefusalStopDetails
from fakes import (
    claude_message,
    claude_request,
    claude_response,
    examples_text_block,
    text_block,
)
from fastapi.testclient import TestClient
from hypothesis import example, given, settings
from hypothesis import strategies as st

CLAUDE_KEY = "synthetic-anthropic-key"
DEFAULT_MODEL = "claude-haiku-4-5-20251001"  # R10's default
OTHER_MODEL = "claude-synthetic-model-for-tests"
TEXT = "Das Kind spielt"
DEGRADED = {"examples": [], "query": TEXT, "error": "examples_unavailable"}
# JSON Schema keywords the structured-outputs docs list as unsupported (numeric, string and array
# constraints). `minItems` is checked separately: 0 and 1 are allowed.
UNSUPPORTED_KEYWORDS = {
    "maxItems",
    "minLength",
    "maxLength",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "multipleOf",
}


def pairs(n: int = 3, query: str = TEXT) -> list[dict]:
    return [
        {
            "de": f"{query} heute im Garten {i}.",
            "en": f"The child plays in the garden {i}.",
        }
        for i in range(n)
    ]


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


@pytest.fixture
def build(fake_nlp, fake_nouns):
    """`build(env, claude=...)` is a TestClient over `create_app(Settings.from_env(env), ...)`.
    Without `claude=`, the lifespan builds the client from settings (the seam's fake class)."""

    def _build(env=None, **injected):
        settings_ = importlib.import_module("rules.settings").Settings.from_env(
            env or {}
        )
        app = importlib.import_module("rules.app").create_app(
            settings_,
            nlp=fake_nlp,
            nouns=fake_nouns,
            http=httpx.AsyncClient(timeout=8.0),
            **injected,
        )
        return TestClient(app, raise_server_exceptions=False)

    return _build


@pytest.fixture
def ask(build, fake_claude, caplog):
    """`ask(env)` sends one `/examples` request with a key set. Returns `(resp, call, records)`:
    the response, the one `messages.create` call's kwargs, and the `rules.upstream` records."""

    def _ask(env=None, text=TEXT):
        caplog.set_level(logging.DEBUG, logger="rules.upstream")
        caplog.clear()
        with build({"ANTHROPIC_API_KEY": CLAUDE_KEY, **(env or {})}) as client:
            resp = client.get("/examples", params={"text": text})
        assert len(fake_claude.calls) == 1, (
            f"expected one Claude call, got {fake_claude.calls}"
        )
        records = [r for r in caplog.records if r.name == "rules.upstream"]
        return resp, fake_claude.calls[0], records

    return _ask


def assert_degraded(resp, records):
    assert resp.status_code == 200, resp.text
    assert resp.json() == DEGRADED
    assert len(records) == 1, (
        f"expected one rules.upstream record, got {[r.getMessage() for r in records]}"
    )
    line = json.loads(records[0].getMessage())
    assert line["endpoint"].lstrip("/") == "examples"
    assert line["upstream"].lower() == "claude"


def output_schema(call: dict) -> dict:
    assert "output_config" in call, (
        f"messages.create was called without output_config; kwargs: {sorted(call)}"
    )
    fmt = call["output_config"]["format"]
    assert fmt["type"] == "json_schema"
    return fmt["schema"]


def walk(schema):
    """Every dict nested anywhere in the schema, the root included."""
    if isinstance(schema, dict):
        yield schema
        for value in schema.values():
            yield from walk(value)
    elif isinstance(schema, list):
        for value in schema:
            yield from walk(value)


# ── the request ──────────────────────────────────────────────────────────────


def test_request_carries_the_examples_schema(ask, fake_claude):
    fake_claude.reply(claude_message(examples_text_block(pairs())))
    _, call, _ = ask()
    schema = output_schema(call)

    assert schema["type"] == "object"
    assert set(schema["properties"]) == {"examples"}
    assert schema["required"] == ["examples"]
    assert schema["additionalProperties"] is False

    array = schema["properties"]["examples"]
    assert array["type"] == "array"
    item = array["items"]
    assert item["type"] == "object"
    assert set(item["properties"]) == {"de", "en"}
    assert item["properties"]["de"]["type"] == "string"
    assert item["properties"]["en"]["type"] == "string"
    assert set(item["required"]) == {"de", "en"}
    assert item["additionalProperties"] is False


def test_schema_uses_only_keywords_the_api_accepts(ask, fake_claude):
    """minItems/maxItems 3 would be rejected or silently dropped, so the count is enforced on the
    answer instead (plan.md OQ9). Every object needs additionalProperties false."""
    fake_claude.reply(claude_message(examples_text_block(pairs())))
    _, call, _ = ask()
    for node in walk(output_schema(call)):
        bad = UNSUPPORTED_KEYWORDS & set(node)
        assert not bad, f"unsupported schema keywords {bad} in {node}"
        if "minItems" in node:
            assert node["minItems"] in (0, 1), (
                f"minItems {node['minItems']} is unsupported"
            )
        if node.get("type") == "object":
            assert node.get("additionalProperties") is False, node


def test_request_is_messages_create_with_settings_model_and_text(ask, fake_claude):
    fake_claude.reply(claude_message(examples_text_block(pairs())))
    _, call, _ = ask({"ANTHROPIC_MODEL": OTHER_MODEL})
    assert call["model"] == OTHER_MODEL
    assert TEXT in json.dumps(call["messages"], ensure_ascii=False)
    output_schema(call)


def test_request_uses_the_default_model(ask, fake_claude):
    fake_claude.reply(claude_message(examples_text_block(pairs())))
    _, call, _ = ask()
    assert call["model"] == DEFAULT_MODEL
    output_schema(call)


# ── a good answer ────────────────────────────────────────────────────────────


def test_ok_answer_gives_three_pairs_in_the_student_shape(ask, fake_claude):
    answer = pairs()
    fake_claude.reply(claude_message(examples_text_block(answer)))
    resp, _, records = ask()
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body == {"examples": answer, "query": TEXT}
    # What apps/student reads: a list at `.examples` of `{de, en}` strings, and `.query`.
    assert isinstance(body["examples"], list) and len(body["examples"]) == 3
    for pair in body["examples"]:
        assert set(pair) == {"de", "en"}
        assert isinstance(pair["de"], str) and isinstance(pair["en"], str)
    assert records == []


def test_ok_answer_keeps_umlauts(ask, fake_claude):
    answer = [
        {
            "de": "Das Kind spielt mit dem Ball im Hof.",
            "en": "The child plays in the yard.",
        },
        {
            "de": "Das Kind spielt gern Fußball.",
            "en": "The child likes playing football.",
        },
        {
            "de": "Das Kind spielt über Mittag drinnen.",
            "en": "The child plays inside at noon.",
        },
    ]
    fake_claude.reply(claude_message(examples_text_block(answer)))
    resp, _, _ = ask()
    assert resp.json() == {"examples": answer, "query": TEXT}


# ── stop_reason before content ───────────────────────────────────────────────


@pytest.mark.parametrize("stop_reason", ["refusal", "max_tokens"])
def test_refused_or_truncated_answer_degrades_even_if_it_parses(
    ask, fake_claude, stop_reason
):
    fake_claude.reply(
        claude_message(examples_text_block(pairs()), stop_reason=stop_reason)
    )
    assert_degraded(*ask()[::2])


def test_refusal_with_stop_details_and_prose_degrades(ask, fake_claude):
    message = claude_message(
        text_block("I can't help with that."), stop_reason="refusal"
    )
    message = message.model_copy(
        update={
            "stop_details": RefusalStopDetails(
                type="refusal", category=None, explanation=None
            )
        }
    )
    fake_claude.reply(message)
    assert_degraded(*ask()[::2])


def test_truncated_json_degrades(ask, fake_claude):
    full = json.dumps({"examples": pairs()})
    fake_claude.reply(
        claude_message(text_block(full[: len(full) // 2]), stop_reason="max_tokens")
    )
    assert_degraded(*ask()[::2])


# ── answers that fail the schema ─────────────────────────────────────────────

ONE = {"de": "Das Kind spielt heute.", "en": "The child plays today."}
SCHEMA_FAILURES = [
    pytest.param(json.dumps({"examples": []}), id="count-0"),
    pytest.param(json.dumps({"examples": pairs(2)}), id="count-2"),
    pytest.param(json.dumps({"examples": pairs(4)}), id="count-4"),
    pytest.param(
        json.dumps({"examples": [*pairs(2), {**ONE, "note": "extra"}]}),
        id="extra-item-key",
    ),
    pytest.param(json.dumps({"examples": pairs(), "extra": 1}), id="extra-root-key"),
    pytest.param(
        json.dumps({"examples": [*pairs(2), {"de": ONE["de"]}]}), id="missing-en"
    ),
    pytest.param(
        json.dumps({"examples": [*pairs(2), {"en": ONE["en"]}]}), id="missing-de"
    ),
    pytest.param(json.dumps({"beispiele": pairs()}), id="missing-examples"),
    pytest.param(json.dumps({}), id="empty-object"),
    pytest.param(
        json.dumps({"examples": [*pairs(2), {"de": 7, "en": ONE["en"]}]}),
        id="de-not-string",
    ),
    pytest.param(
        json.dumps({"examples": [*pairs(2), {"de": ONE["de"], "en": None}]}),
        id="en-null",
    ),
    pytest.param(
        json.dumps({"examples": [*pairs(2), "Das Kind spielt."]}), id="item-string"
    ),
    pytest.param(
        json.dumps({"examples": {"de": ONE["de"], "en": ONE["en"]}}),
        id="examples-object",
    ),
    pytest.param(json.dumps(pairs()), id="bare-list-old-format"),
    pytest.param(
        "```json\n" + json.dumps({"examples": pairs()}) + "\n```", id="fenced-json"
    ),
    pytest.param("Hier sind drei Beispiele.", id="not-json"),
    pytest.param("", id="empty-text"),
    pytest.param(json.dumps("Das Kind spielt."), id="json-string"),
    pytest.param("null", id="json-null"),
]


@pytest.mark.parametrize("text", SCHEMA_FAILURES)
def test_answer_that_fails_the_schema_degrades(ask, fake_claude, text):
    fake_claude.reply(claude_message(text_block(text)))
    assert_degraded(*ask()[::2])


PAIR_TEXT = st.text(
    alphabet=st.characters(blacklist_categories=("Cs", "Cc")), min_size=1, max_size=40
)
PAIR = st.fixed_dictionaries({"de": PAIR_TEXT, "en": PAIR_TEXT})


def test_property_success_exactly_when_three_pairs():
    """Over `upstreams.examples` itself (the pinned interface): a schema-shaped answer of n string
    pairs succeeds, unchanged, exactly when n is 3; any other n is `examples_unavailable`."""
    upstreams = importlib.import_module("rules.upstreams")

    class Client:
        def __init__(self, answer):
            self.messages = self
            self.answer = answer

        async def create(self, **kwargs):
            return claude_message(examples_text_block(self.answer))

    # Under CI=true Hypothesis derandomizes, and a fixed seed may never draw exactly three pairs, so
    # the boundary cases are always run explicitly.
    @settings(max_examples=60, deadline=None)
    @example(answer=pairs(3))
    @example(answer=pairs(2))
    @example(answer=pairs(4))
    @given(answer=st.lists(PAIR, min_size=0, max_size=6))
    def check(answer):
        body = asyncio.run(
            upstreams.examples(TEXT, claude=Client(answer), model=DEFAULT_MODEL)
        )
        if len(answer) == 3:
            assert body == {"examples": answer, "query": TEXT}
        else:
            assert body == DEGRADED

    check()


# ── SDK errors ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "make_exc",
    [
        lambda: anthropic.APIConnectionError(request=claude_request()),
        lambda: anthropic.APITimeoutError(request=claude_request()),
        lambda: anthropic.BadRequestError(
            "synthetic schema rejected", response=claude_response(400), body=None
        ),
        lambda: anthropic.AuthenticationError(
            "synthetic bad key", response=claude_response(401), body=None
        ),
        lambda: anthropic.RateLimitError(
            "synthetic rate limit", response=claude_response(429), body=None
        ),
        lambda: anthropic.InternalServerError(
            "synthetic server error", response=claude_response(500), body=None
        ),
        lambda: anthropic.APIStatusError(
            "synthetic overloaded", response=claude_response(529), body=None
        ),
        lambda: anthropic.APIResponseValidationError(claude_response(200), body=None),
    ],
    ids=[
        "connection",
        "timeout",
        "bad-request-400",
        "auth-401",
        "rate-limit-429",
        "server-500",
        "overloaded-529",
        "response-validation",
    ],
)
def test_sdk_error_degrades_with_one_failure_record(ask, fake_claude, make_exc):
    exc = make_exc()
    fake_claude.fail(exc)
    resp, _, records = ask()
    assert_degraded(resp, records)
    assert json.loads(records[0].getMessage())["error"] == type(exc).__name__


# ── no key ───────────────────────────────────────────────────────────────────


def test_no_key_gives_no_key_and_builds_no_client(build, fake_claude):
    with build({}) as client:
        resp = client.get("/examples", params={"text": TEXT})
    assert resp.status_code == 200
    assert resp.json() == {"examples": [], "query": TEXT, "error": "no_key"}
    assert fake_claude.clients == []
    assert fake_claude.calls == []
