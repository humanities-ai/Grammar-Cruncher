"""The two keyed upstreams, DeepL and Claude. Each takes its client as a parameter (R12)."""

import json

import anthropic
import httpx

# Upstream failures that degrade to a fallback shape; anything else is a bug and
# propagates to FastAPI's generic 500. ValueError covers JSON decoding; KeyError,
# IndexError and TypeError cover upstream bodies of the wrong shape.
HTTP_FAILURES = (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError)
CLAUDE_FAILURES = (anthropic.APIError, ValueError, KeyError, IndexError, TypeError)


async def examples(text: str, *, claude, model: str) -> dict:
    query = text
    if claude is None:
        return {"examples": [], "query": query, "error": "no_key"}

    prompt = (
        f'A student is building a German sentence. They have constructed the beginning: "{query}"\n\n'
        "Write 3 example sentences that begin with exactly that phrase (preserve the capitalization as given). "
        "Keep vocabulary and grammar simple — A1 to B1 level at most. Each sentence should be 6–14 words long "
        "and sound like natural everyday German.\n\n"
        "Respond with only a JSON array, no explanation or markdown:\n"
        '[{"de": "...", "en": "..."}, {"de": "...", "en": "..."}, {"de": "...", "en": "..."}]'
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
        )
        block = message.content[0]
        if block.type != "text":
            return {"examples": [], "query": query}
        raw = block.text.strip()
        # Strip markdown code fences if the model wraps output
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            raw = raw.removeprefix("json")
            raw = raw.strip()
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return {"examples": parsed, "query": query}
    except CLAUDE_FAILURES:
        return {"examples": [], "query": query}

    return {"examples": [], "query": query}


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
    except HTTP_FAILURES as e:
        return {"translation": None, "error": str(e)}
