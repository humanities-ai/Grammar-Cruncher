"""R9: Wiktionary parse, LRU cache by lemma, failures not cached, and the User-Agent (plan.md T5.1).

Pinned against plan.md "Interfaces":
  - `parse_conjugation(wikitext, lemma) -> dict` is pure: the verb shape, or
    `{error: "no_conjugation_template"}` / `{error: "incomplete_template"}` (today's codes).
  - `user_agent(contact)` is exactly
    `GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; {contact}) httpx`.
  - `fetch_verb(lemma, *, http, contact, cache)` and `WiktionaryCache(maxsize=4096)`.

The cache rules (R9, OQ6.4):
  - one fetch per lemma while it stays cached;
  - a failed fetch (transport error, 403/429/503, non-JSON, a body of the wrong shape, no page) is
    not cached, so the next call fetches again;
  - a fetched page without the conjugation template is cached like a success;
  - least-recently-used eviction, default bound 4,096 entries.

The app passes the contact (`WIKIMEDIA_CONTACT`) and one cache to `fetch_verb`, so `/paradigm`
sends the configured User-Agent and asks once per lemma. The `WiktionaryCache` interface has only
its constructor pinned, so every cache test observes behaviour: how many requests reach the
recording transport (tests/unit/conftest.py). All data is synthetic.
"""

import importlib
import json
import logging

import anthropic
import httpx
import pytest
from fakes import FakeToken
from fastapi.testclient import TestClient

CONTACT = "rules-tests@example.org"
DEFAULT_CONTACT = "webmaster@ufl.edu"
CLAUDE_KEY = "synthetic-anthropic-key"
UNAVAILABLE = {"error": "wiktionary_unavailable"}
NO_TEMPLATE = {"error": "no_conjugation_template"}
INCOMPLETE = {"error": "incomplete_template"}

SPIELEN_WIKITEXT = """== spielen ({{Sprache|Deutsch}}) ==
=== {{Wortart|Verb|Deutsch}} ===
Synthetic text before the template.
{{Deutsch Verb Übersicht
|Präsens_ich=spiele
|Präsens_du=spielst
|Präsens_er, sie, es=spielt
|Präteritum_ich=spielte
|Partizip II=gespielt
|Hilfsverb=haben
}}
Synthetic text after the template.
"""
SPIELEN = {
    "type": "verb",
    "lemma": "spielen",
    "partizip_ii": "gespielt",
    "hilfsverb": "haben",
    "present": {
        "ich": "spiele",
        "du": "spielst",
        "er/sie/es": "spielt",
        "wir": "spielen",
        "ihr": "spielt",
        "sie/Sie": "spielen",
    },
    "simple_past": {
        "ich": "spielte",
        "du": "spieltest",
        "er/sie/es": "spielte",
        "wir": "spielten",
        "ihr": "spieltet",
        "sie/Sie": "spielten",
    },
}
NO_TEMPLATE_WIKITEXT = (
    "== spielen ({{Sprache|Deutsch}}) ==\nSynthetic page, no template.\n"
)
INCOMPLETE_WIKITEXT = """{{Deutsch Verb Übersicht
|Präsens_ich=spiele
|Partizip II=gespielt
}}
"""


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


def wiktionary():
    return importlib.import_module("rules.wiktionary")


def wiki_json(wikitext: str, title: str = "spielen") -> dict:
    page = {"title": title, "revisions": [{"slots": {"main": {"*": wikitext}}}]}
    return {"query": {"pages": {"4242": page}}}


def titles(fake_http) -> list[str]:
    return [r.url.params["titles"] for r in fake_http.requests]


def connect_error(request):
    return httpx.ConnectError("synthetic connect failure", request=request)


FAILURES = [
    pytest.param(lambda f: f.fail(connect_error), id="connect-error"),
    pytest.param(lambda f: f.respond(403, json=wiki_json(SPIELEN_WIKITEXT)), id="403"),
    pytest.param(lambda f: f.respond(429, json=wiki_json(SPIELEN_WIKITEXT)), id="429"),
    pytest.param(lambda f: f.respond(503, text="synthetic outage"), id="503"),
    pytest.param(lambda f: f.respond(text="<html>synthetic</html>"), id="non-json"),
    pytest.param(lambda f: f.respond(json={"batchcomplete": ""}), id="wrong-shape"),
    pytest.param(lambda f: f.respond(json={"query": {"pages": {}}}), id="no-page"),
]


# ── parse_conjugation (pure) ─────────────────────────────────────────────────


def test_parse_conjugation_complete_template(fake_http):
    assert wiktionary().parse_conjugation(SPIELEN_WIKITEXT, "spielen") == SPIELEN
    assert fake_http.requests == []


def test_parse_conjugation_uses_the_lemma_it_is_given():
    """The plural heuristics read the lemma argument, not the page."""
    body = wiktionary().parse_conjugation(
        SPIELEN_WIKITEXT.replace("spiel", "arbeit"), "arbeiten"
    )
    assert body["lemma"] == "arbeiten"
    assert body["present"]["ihr"] == "arbeitet"
    assert body["present"]["wir"] == "arbeiten"


@pytest.mark.parametrize(
    ("wikitext", "expected"),
    [
        (NO_TEMPLATE_WIKITEXT, NO_TEMPLATE),
        (INCOMPLETE_WIKITEXT, INCOMPLETE),
        ("", NO_TEMPLATE),
    ],
    ids=["missing-template", "incomplete-template", "empty-page"],
)
def test_parse_conjugation_unusable_template(fake_http, wikitext, expected):
    assert wiktionary().parse_conjugation(wikitext, "spielen") == expected
    assert fake_http.requests == []


# ── user_agent ───────────────────────────────────────────────────────────────


def test_user_agent_carries_the_contact():
    assert wiktionary().user_agent(CONTACT) == (
        f"GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; {CONTACT}) httpx"
    )


def test_default_contact_gives_todays_user_agent():
    settings = importlib.import_module("rules.settings").Settings.from_env({})
    assert settings.wikimedia_contact == DEFAULT_CONTACT
    assert wiktionary().user_agent(settings.wikimedia_contact) == (
        "GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; webmaster@ufl.edu) httpx"
    )


# ── fetch_verb and the cache ─────────────────────────────────────────────────


async def fetch(lemma, *, cache, contact=CONTACT):
    async with httpx.AsyncClient(timeout=8.0) as http:
        return await wiktionary().fetch_verb(
            lemma, http=http, contact=contact, cache=cache
        )


async def test_fetch_verb_sends_the_contact_in_the_user_agent(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    body = await fetch("spielen", cache=wiktionary().WiktionaryCache())
    assert body == SPIELEN
    [request] = fake_http.requests
    assert request.headers["user-agent"] == wiktionary().user_agent(CONTACT)
    assert CONTACT in request.headers["user-agent"]
    assert DEFAULT_CONTACT not in request.headers["user-agent"]
    assert request.url.params["titles"] == "spielen"


async def test_fetch_verb_result_is_parse_conjugation_of_the_page(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    body = await fetch("spielen", cache=wiktionary().WiktionaryCache())
    assert body == wiktionary().parse_conjugation(SPIELEN_WIKITEXT, "spielen")


async def test_cache_hit_makes_no_second_request(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    cache = wiktionary().WiktionaryCache()
    first = await fetch("spielen", cache=cache)
    second = await fetch("spielen", cache=cache)
    assert first == second == SPIELEN
    assert titles(fake_http) == ["spielen"]


async def test_cache_is_keyed_by_lemma(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    cache = wiktionary().WiktionaryCache()
    await fetch("spielen", cache=cache)
    other = await fetch("arbeiten", cache=cache)
    assert other["lemma"] == "arbeiten"
    assert titles(fake_http) == ["spielen", "arbeiten"]


async def test_separate_caches_do_not_share_entries(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    await fetch("spielen", cache=wiktionary().WiktionaryCache())
    await fetch("spielen", cache=wiktionary().WiktionaryCache())
    assert titles(fake_http) == ["spielen", "spielen"]


@pytest.mark.parametrize("arrange_failure", FAILURES)
async def test_failed_fetch_is_not_cached(fake_http, arrange_failure):
    cache = wiktionary().WiktionaryCache()
    arrange_failure(fake_http)
    assert await fetch("spielen", cache=cache) == UNAVAILABLE

    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    assert await fetch("spielen", cache=cache) == SPIELEN, (
        "the failure was served from cache"
    )
    assert titles(fake_http) == ["spielen", "spielen"]

    # The success that followed is cached.
    assert await fetch("spielen", cache=cache) == SPIELEN
    assert len(fake_http.requests) == 2


async def test_page_without_the_template_is_cached(fake_http):
    """OQ6.4: the page was fetched; asking again would get the same page."""
    cache = wiktionary().WiktionaryCache()
    fake_http.respond(json=wiki_json(NO_TEMPLATE_WIKITEXT))
    assert await fetch("spielen", cache=cache) == NO_TEMPLATE

    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    assert await fetch("spielen", cache=cache) == NO_TEMPLATE
    assert titles(fake_http) == ["spielen"]


async def test_cache_evicts_the_least_recently_used_lemma(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    cache = wiktionary().WiktionaryCache(maxsize=2)
    await fetch("alpha", cache=cache)  # miss            [alpha]
    await fetch("beta", cache=cache)  # miss             [alpha, beta]
    await fetch("alpha", cache=cache)  # hit: most recent [beta, alpha]
    await fetch("gamma", cache=cache)  # miss, evicts beta [alpha, gamma]
    await fetch("alpha", cache=cache)  # hit              [gamma, alpha]
    await fetch("beta", cache=cache)  # miss, evicts gamma [alpha, beta]
    await fetch("gamma", cache=cache)  # miss
    assert titles(fake_http) == ["alpha", "beta", "gamma", "beta", "gamma"], (
        "expected least-recently-used eviction (a FIFO cache would refetch alpha)"
    )


async def test_default_cache_holds_4096_lemmas(fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    cache = wiktionary().WiktionaryCache()
    async with httpx.AsyncClient(timeout=8.0) as http:

        async def get(lemma):
            return await wiktionary().fetch_verb(
                lemma, http=http, contact=CONTACT, cache=cache
            )

        for i in range(4096):
            await get(f"lemma{i}")
        assert len(fake_http.requests) == 4096

        await get("lemma0")  # still cached at 4,096 entries; now the most recent
        assert len(fake_http.requests) == 4096, (
            "the cache holds fewer than 4,096 lemmas"
        )

        await get("lemma4096")  # one past the bound: evicts lemma1, the least recent
        await get("lemma0")
        assert len(fake_http.requests) == 4097
        await get("lemma1")
        assert len(fake_http.requests) == 4098, "the cache holds more than 4,096 lemmas"


MALFORMED_BODIES = [
    pytest.param({"query": {"pages": []}}, id="pages-is-a-list"),
    pytest.param(
        {"query": {"pages": {"1": {"revisions": [{"slots": {"main": {"*": 5}}}]}}}},
        id="wikitext-is-not-a-string",
    ),
]


@pytest.mark.parametrize("body", MALFORMED_BODIES)
async def test_malformed_200_body_degrades_logs_once_and_is_not_cached(
    fake_http, caplog, body
):
    """A 200 whose JSON has the wrong shape is a named failure (R6): the fixed error code, one
    `rules.upstream` line, nothing stored, and a later good answer is fetched afresh."""
    cache = wiktionary().WiktionaryCache()
    fake_http.respond(json=body)
    with caplog.at_level(logging.WARNING, logger="rules.upstream"):
        assert await fetch("spielen", cache=cache) == UNAVAILABLE
    failures = [r for r in caplog.records if r.name == "rules.upstream"]
    assert len(failures) == 1, [r.getMessage() for r in failures]
    assert json.loads(failures[0].getMessage())["error"] == "UpstreamShapeError"
    assert cache.get("spielen") is None, "the failure was cached"

    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    assert await fetch("spielen", cache=cache) == SPIELEN
    assert titles(fake_http) == ["spielen", "spielen"]


MISSING_PAGE = {
    "query": {"pages": {"-1": {"ns": 0, "title": "spielen", "missing": ""}}}
}
NOT_FOUND = {"error": "not_found"}


async def test_missing_page_is_a_cached_not_found_with_no_failure_log(
    fake_http, caplog
):
    """MediaWiki answers a title with no page 200 and a `missing` marker. That is a fetched
    answer, not an outage: `not_found`, cached like `no_conjugation_template`, nothing logged."""
    cache = wiktionary().WiktionaryCache()
    fake_http.respond(json=MISSING_PAGE)
    with caplog.at_level(logging.WARNING, logger="rules.upstream"):
        first = await fetch("spielen", cache=cache)
        second = await fetch("spielen", cache=cache)
    assert first == second == NOT_FOUND
    assert titles(fake_http) == ["spielen"], "the second call was not served from cache"
    assert [r for r in caplog.records if r.name == "rules.upstream"] == []
    assert cache.get("spielen") == NOT_FOUND


# ── through the app ──────────────────────────────────────────────────────────


@pytest.fixture
def paradigm_client(fake_nlp, fake_nouns):
    """`paradigm_client(env)`: a TestClient over `create_app(Settings.from_env(env), ...)`."""
    fake_nlp.analyses["spielst"] = [FakeToken("spielst", "spielen", "VERB")]

    def _client(env):
        settings = importlib.import_module("rules.settings").Settings.from_env(env)
        app = importlib.import_module("rules.app").create_app(
            settings,
            nlp=fake_nlp,
            nouns=fake_nouns,
            http=httpx.AsyncClient(timeout=8.0),
            claude=anthropic.AsyncAnthropic(api_key=CLAUDE_KEY),
        )
        return TestClient(app, raise_server_exceptions=False)

    return _client


def test_paradigm_sends_the_configured_contact(paradigm_client, fake_http):
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    with paradigm_client({"WIKIMEDIA_CONTACT": CONTACT}) as client:
        resp = client.get("/paradigm", params={"spelling": "spielt"})
    assert resp.status_code == 200
    assert resp.json() == SPIELEN
    [request] = fake_http.requests
    assert request.headers["user-agent"] == wiktionary().user_agent(CONTACT)
    assert DEFAULT_CONTACT not in request.headers["user-agent"]


def test_paradigm_contact_from_the_process_environment(
    monkeypatch, rule_engine, fake_http
):
    """`uvicorn main:app` builds Settings from os.environ, so WIKIMEDIA_CONTACT set there applies."""
    monkeypatch.setenv("WIKIMEDIA_CONTACT", CONTACT)
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "spielt"})
    assert resp.status_code == 200
    [request] = fake_http.requests
    assert request.headers["user-agent"] == wiktionary().user_agent(CONTACT)


def test_paradigm_asks_wiktionary_once_per_lemma(paradigm_client, fake_http):
    """`spielt` and `spielst` share the lemma `spielen`, so the second is a cache hit."""
    fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
    with paradigm_client({}) as client:
        bodies = [
            client.get("/paradigm", params={"spelling": s}).json()
            for s in ("spielt", "spielst", "spielt")
        ]
    assert bodies == [SPIELEN, SPIELEN, SPIELEN]
    assert titles(fake_http) == ["spielen"]


def test_paradigm_retries_after_a_failure(paradigm_client, fake_http):
    fake_http.respond(503, text="synthetic outage")
    with paradigm_client({}) as client:
        first = client.get("/paradigm", params={"spelling": "spielt"})
        fake_http.respond(json=wiki_json(SPIELEN_WIKITEXT))
        second = client.get("/paradigm", params={"spelling": "spielt"})
        third = client.get("/paradigm", params={"spelling": "spielt"})
    assert first.json() == UNAVAILABLE
    assert second.json() == SPIELEN
    assert third.json() == SPIELEN
    assert titles(fake_http) == ["spielen", "spielen"]


def test_paradigm_for_a_verb_with_no_wiktionary_page_is_not_found(
    paradigm_client, fake_http
):
    fake_http.respond(json=MISSING_PAGE)
    with paradigm_client({}) as client:
        responses = [
            client.get("/paradigm", params={"spelling": "spielt"}) for _ in range(2)
        ]
    assert [r.status_code for r in responses] == [200, 200]
    assert [r.json() for r in responses] == [NOT_FOUND, NOT_FOUND]
    assert titles(fake_http) == ["spielen"]
