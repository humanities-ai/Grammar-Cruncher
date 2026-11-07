"""The two keyed upstreams, DeepL and Claude. Each takes its client as a parameter (R12)."""

import json
import logging
from datetime import UTC, datetime

import anthropic
import httpx

failure_log = logging.getLogger("rules.upstream")

# Upstream failures that degrade to a fallback shape; anything else is a bug and
# propagates to FastAPI's generic 500. ValueError covers JSON decoding; KeyError,
# IndexError and TypeError cover upstream bodies of the wrong shape.
HTTP_FAILURES = (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError)
CLAUDE_FAILURES = (anthropic.APIError, ValueError, KeyError, IndexError, TypeError)


class UpstreamShapeError(ValueError):
    """An upstream answered, but not with the shape we need (no page, non-text block, not a list).
    A ValueError, so it is one of the named failures; only its class name is ever logged."""


def log_upstream_failure(endpoint: str, upstream: str, exc: BaseException) -> None:
    """Write one JSON line for a named upstream failure (R7). The fields are fixed: the time, the
    endpoint, the upstream and the exception's class name. Never the exception text, its traceback
    or anything from the request, because those can carry what the student typed."""
    failure_log.warning(
        json.dumps(
            {
                "time": datetime.now(UTC).isoformat(timespec="seconds"),
                "endpoint": endpoint,
                "upstream": upstream,
                "error": type(exc).__name__,
            }
        )
    )


EXAMPLE_COUNT = 3

# The answer's shape, sent as the structured-output schema (R11). The API accepts array `minItems`
# only as 0 or 1 and has no `maxItems`, so the schema carries no count; `_check_examples` enforces
# exactly EXAMPLE_COUNT on the answer.
EXAMPLES_SCHEMA = {
    "type": "object",
    "properties": {
        "examples": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"de": {"type": "string"}, "en": {"type": "string"}},
                "required": ["de", "en"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["examples"],
    "additionalProperties": False,
}


def _check_examples(parsed: object) -> list[dict]:
    """The `examples` list of a schema-shaped answer, or UpstreamShapeError. Exact: a root object
    whose only key is `examples`, a list of EXAMPLE_COUNT items, each an object whose only keys are
    `de` and `en`, both strings."""
    if not isinstance(parsed, dict) or set(parsed) != {"examples"}:
        raise UpstreamShapeError("answer is not an object with exactly the key examples")
    items = parsed["examples"]
    if not isinstance(items, list) or len(items) != EXAMPLE_COUNT:
        raise UpstreamShapeError("examples is not a list of three items")
    for item in items:
        if (
            not isinstance(item, dict)
            or set(item) != {"de", "en"}
            or not isinstance(item["de"], str)
            or not isinstance(item["en"], str)
        ):
            raise UpstreamShapeError("an example is not exactly a de string and an en string")
    return items


async def examples(text: str, *, claude, model: str) -> dict:
    query = text
    if claude is None:
        return {"examples": [], "query": query, "error": "no_key"}

    prompt = (
        f'A student is building a German sentence. They have constructed the beginning: "{query}"\n\n'
        f"Write exactly {EXAMPLE_COUNT} example sentences that begin with exactly that phrase "
        "(preserve the capitalization as given). "
        "Keep vocabulary and grammar simple — A1 to B1 level at most. Each sentence should be 6–14 words long "
        "and sound like natural everyday German. For each, give the German sentence (de) and its English "
        "translation (en)."
    )

    try:
        message = await claude.messages.create(
            model=model,
            max_tokens=512,
            system=(
                "You are a German language example generator for a university grammar learning app. "
                "Generate short, natural, grammatically correct German example sentences."
            ),
            messages=[{"role": "user", "content": prompt}],
            output_config={"format": {"type": "json_schema", "schema": EXAMPLES_SCHEMA}},
        )
        # stop_reason first: a refusal or a truncated answer is not trusted even if it parses.
        if message.stop_reason != "end_turn":
            raise UpstreamShapeError("answer did not end normally")
        block = message.content[0]
        if block.type != "text":
            raise UpstreamShapeError("first content block is not text")
        found = _check_examples(json.loads(block.text))
    except CLAUDE_FAILURES as exc:
        log_upstream_failure("examples", "claude", exc)
        return {"examples": [], "query": query, "error": "examples_unavailable"}

    return {"examples": found, "query": query}


async def translate(text: str, *, http, api_key: str | None) -> dict:
    if not api_key:
        return {"translation": None, "error": "no_key"}
    base = "https://api-free.deepl.com" if api_key.endswith(":fx") else "https://api.deepl.com"
    try:
        r = await http.post(
            f"{base}/v2/translate",
            headers={"Authorization": f"DeepL-Auth-Key {api_key}"},
            data={
                "text": text,
                "source_lang": "DE",
                "target_lang": "EN",
            },
        )
        r.raise_for_status()
        result = r.json()
        return {"translation": result["translations"][0]["text"], "error": None}
    except HTTP_FAILURES as exc:
        log_upstream_failure("translate", "deepl", exc)
        return {"translation": None, "error": "translate_unavailable"}
