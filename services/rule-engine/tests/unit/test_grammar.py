"""R12 and R16: pure grammar helpers, and nothing heavy at import time (plan.md, T2.2).

- `rules.grammar` holds the conjugation heuristics, the token labelling and the noun paradigm,
  importable without spaCy. Until T2.3 writes it, these fail with `ModuleNotFoundError: rules`.
- Importing `main` loads no model, no noun table and builds no client (audit #13). The lifespan
  does that, once, and closes what it opened (R12). Until T2.3, the import test fails on the fake
  `spacy.load` refusing to run, and the shared-client tests fail on a client per request.
- `create_app(nlp=, nouns=, http=, claude=)` uses injected objects as they are (plan.md,
  "Signatures"). Until T2.3, it fails with `ModuleNotFoundError: rules`.

Each test imports `rules.*` in its body, so a missing module fails that test, never a fixture.
Every upstream is faked (tests/unit/conftest.py); all data is synthetic.
"""

import importlib

import anthropic
import german_nouns.lookup
import httpx
import pytest
from fakes import (
    FakeMorph,
    FakeNouns,
    FakeToken,
    claude_message,
    examples_text_block,
    make_anthropic_class,
    make_async_client_class,
)
from fastapi.testclient import TestClient

DEEPL_KEY = "synthetic-deepl-key:fx"
CLAUDE_KEY = "synthetic-anthropic-key"
WIKITEXT = """{{Deutsch Verb Übersicht
|Präsens_ich=spiele
|Präsens_du=spielst
|Präsens_er, sie, es=spielt
|Präteritum_ich=spielte
|Partizip II=gespielt
|Hilfsverb=haben
}}
"""
WIKI_JSON = {
    "query": {"pages": {"1": {"revisions": [{"slots": {"main": {"*": WIKITEXT}}}]}}}
}


@pytest.fixture
def grammar(load_main, fake_spacy):
    """Returns an importer: `grammar()` is a fresh `rules.grammar`, imported under the seams with
    model loading forbidden. `load_main` drops any cached `main`/`rules*` around the test."""
    fake_spacy.fail_on_load = True

    def _import():
        return importlib.import_module("rules.grammar")

    return _import


# ── _present_plural ──────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("infinitive", "expected"),
    [
        ("spielen", {"wir": "spielen", "ihr": "spielt", "sie/Sie": "spielen"}),
        ("arbeiten", {"wir": "arbeiten", "ihr": "arbeitet", "sie/Sie": "arbeiten"}),
        ("finden", {"wir": "finden", "ihr": "findet", "sie/Sie": "finden"}),
        ("wandern", {"wir": "wandern", "ihr": "wandert", "sie/Sie": "wandern"}),
        ("tun", {"wir": "tun", "ihr": "tut", "sie/Sie": "tun"}),
        ("sein", {"wir": "sind", "ihr": "seid", "sie/Sie": "sind"}),
    ],
    ids=["regular", "t-stem", "d-stem", "n-infinitive", "short-n-infinitive", "sein"],
)
def test_present_plural(grammar, infinitive, expected):
    assert grammar()._present_plural(infinitive) == expected


# ── _past_forms ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("ich", "expected"),
    [
        (
            "spielte",
            {
                "du": "spieltest",
                "er/sie/es": "spielte",
                "wir": "spielten",
                "ihr": "spieltet",
                "sie/Sie": "spielten",
            },
        ),
        (
            "ging",
            {
                "du": "gingst",
                "er/sie/es": "ging",
                "wir": "gingen",
                "ihr": "gingt",
                "sie/Sie": "gingen",
            },
        ),
        (
            "las",
            {
                "du": "last",
                "er/sie/es": "las",
                "wir": "lasen",
                "ihr": "last",
                "sie/Sie": "lasen",
            },
        ),
        (
            "aß",
            {
                "du": "aßt",
                "er/sie/es": "aß",
                "wir": "aßen",
                "ihr": "aßt",
                "sie/Sie": "aßen",
            },
        ),
        (
            "schmolz",
            {
                "du": "schmolzt",
                "er/sie/es": "schmolz",
                "wir": "schmolzen",
                "ihr": "schmolzt",
                "sie/Sie": "schmolzen",
            },
        ),
        (
            "wuchs",
            {
                "du": "wuchst",
                "er/sie/es": "wuchs",
                "wir": "wuchsen",
                "ihr": "wuchst",
                "sie/Sie": "wuchsen",
            },
        ),
    ],
    ids=[
        "e-ending",
        "consonant",
        "sibilant-s",
        "sibilant-sz",
        "sibilant-z",
        "sibilant-chs",
    ],
)
def test_past_forms(grammar, ich, expected):
    assert grammar()._past_forms(ich) == expected


def test_past_forms_sibilant_x(grammar):
    assert grammar()._past_forms("boxte")["du"] == "boxtest"  # ends in -e, not -x
    assert grammar()._past_forms("fax")["du"] == "faxt"


# ── analyse_token ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("token", "expected"),
    [
        (
            FakeToken(
                "Kindern",
                "Kind",
                "NOUN",
                FakeMorph(
                    {"Gender": "Neut", "Case": "Dat", "Number": "Plur", "Tense": "Pres"}
                ),
            ),
            {
                "text": "Kindern",
                "lemma": "Kind",
                "pos": "Noun",
                # Tense is not a NOUN feature, so it is left out.
                "features": {"Gender": "Neuter", "Case": "Dative", "Number": "Plural"},
            },
        ),
        (
            FakeToken(
                "spielte",
                "spielen",
                "VERB",
                FakeMorph(
                    {
                        "Tense": "Past",
                        "Person": "1",
                        "Number": "Sing",
                        "Mood": "Sub",
                        "VerbForm": "Fin",
                    }
                ),
            ),
            {
                "text": "spielte",
                "lemma": "spielen",
                "pos": "Verb",
                "features": {
                    "Tense": "Past",
                    "Person": "1st",
                    "Number": "Singular",
                    "Mood": "Subjunctive",
                    "VerbForm": "Finite",
                },
            },
        ),
        (
            FakeToken(
                "hat", "haben", "AUX", FakeMorph({"Mood": "Imp", "VerbForm": "Inf"})
            ),
            {
                "text": "hat",
                "lemma": "haben",
                "pos": "Auxiliary Verb",
                "features": {"Mood": "Imperative", "VerbForm": "Infinitive"},
            },
        ),
        (
            FakeToken(
                "ein", "ein", "DET", FakeMorph({"Definite": "Ind", "Case": "Voc"})
            ),
            {
                "text": "ein",
                "lemma": "ein",
                "pos": "Article",
                # An unknown raw value passes through unlabelled.
                "features": {"Definite": "Indefinite", "Case": "Voc"},
            },
        ),
        (
            FakeToken("weil", "weil", "SCONJ", FakeMorph({"Gender": "Masc"})),
            {"text": "weil", "lemma": "weil", "pos": "Conjunction", "features": {}},
        ),
        (
            FakeToken(
                "Anna", "Anna", "PROPN", FakeMorph({"Gender": "Fem", "Case": "Gen"})
            ),
            {
                "text": "Anna",
                "lemma": "Anna",
                "pos": "Proper Noun",
                "features": {"Gender": "Feminine", "Case": "Genitive"},
            },
        ),
        (
            FakeToken("ach", "ach", "INTJ", FakeMorph({"Number": "Sing"})),
            # An unlabelled POS is capitalised; it has no relevant features.
            {"text": "ach", "lemma": "ach", "pos": "Intj", "features": {}},
        ),
    ],
    ids=[
        "noun",
        "verb",
        "aux",
        "det-unknown-value",
        "sconj",
        "propn",
        "unlabelled-pos",
    ],
)
def test_analyse_token(grammar, token, expected):
    assert grammar().analyse_token(token) == expected


def test_pos_labels_cover_what_the_apps_show(grammar):
    labels = grammar().POS_LABELS
    assert labels["NOUN"] == "Noun"
    assert labels["VERB"] == "Verb"
    assert labels["DET"] == "Article"
    assert labels["ADP"] == "Preposition"
    assert labels["CCONJ"] == labels["SCONJ"] == "Conjunction"


# ── noun_paradigm ────────────────────────────────────────────────────────────


def entry(genus, **flexion):
    """A german_nouns-style entry. `flexion` keys use `_` for the space: `nominativ_singular`."""
    data = {"flexion": {k.replace("_", " "): v for k, v in flexion.items()}}
    if genus is not None:
        data["genus"] = genus
    return data


FULL = {
    "nominativ_singular": "Wort",
    "akkusativ_singular": "Wort",
    "dativ_singular": "Wort",
    "genitiv_singular": "Wortes",
    "nominativ_plural": "Wörter",
    "akkusativ_plural": "Wörter",
    "dativ_plural": "Wörtern",
    "genitiv_plural": "Wörter",
}
PLURAL = {
    "Nominative": "die Wörter",
    "Accusative": "die Wörter",
    "Dative": "den Wörtern",
    "Genitive": "der Wörter",
}


@pytest.mark.parametrize(
    ("genus", "gender", "singular_articles"),
    [
        ("m", "Masculine", ("der", "den", "dem", "des")),
        ("f", "Feminine", ("die", "die", "der", "der")),
        ("n", "Neuter", ("das", "das", "dem", "des")),
        (None, "Feminine", ("die", "die", "der", "der")),  # no genus defaults to f
        (
            "x",
            "x",
            ("die", "die", "der", "der"),
        ),  # unknown genus: f articles, raw label
    ],
    ids=["m", "f", "n", "missing", "unknown"],
)
def test_noun_paradigm_genus(grammar, genus, gender, singular_articles):
    table = FakeNouns({"Wort": [entry(genus, **FULL)]})
    nom, acc, dat, gen = singular_articles
    assert grammar().noun_paradigm("Wort", nouns=table) == {
        "type": "noun",
        "lemma": "Wort",
        "gender": gender,
        "singular": {
            "Nominative": f"{nom} Wort",
            "Accusative": f"{acc} Wort",
            "Dative": f"{dat} Wort",
            "Genitive": f"{gen} Wortes",
        },
        "plural": PLURAL,
    }


def test_noun_paradigm_plural_only_noun(grammar):
    plural_only = {k: v for k, v in FULL.items() if k.endswith("plural")}
    table = FakeNouns({"Wort": [entry("pl", **plural_only)]})
    body = grammar().noun_paradigm("Wort", nouns=table)
    assert body["gender"] == "Plural only"
    assert body["singular"] == dict.fromkeys(PLURAL, "—")
    assert body["plural"] == PLURAL


def test_noun_paradigm_missing_case_is_a_dash(grammar):
    partial = {k: v for k, v in FULL.items() if not k.startswith("genitiv")}
    table = FakeNouns({"Wort": [entry("n", **partial)]})
    body = grammar().noun_paradigm("Wort", nouns=table)
    assert body["singular"]["Genitive"] == "—"
    assert body["plural"]["Genitive"] == "—"
    assert body["singular"]["Nominative"] == "das Wort"


def test_noun_paradigm_uses_the_first_entry(grammar):
    table = FakeNouns({"Wort": [entry("m", **FULL), entry("f", **FULL)]})
    assert grammar().noun_paradigm("Wort", nouns=table)["gender"] == "Masculine"


def test_noun_paradigm_not_found(grammar):
    assert grammar().noun_paradigm("Quatschwort", nouns=FakeNouns({})) == {
        "error": "not_found"
    }


# ── Import time and the lifespan (R12) ───────────────────────────────────────


@pytest.fixture
def nouns_built(monkeypatch, fake_nouns):
    """Count `german_nouns.lookup.Nouns()` calls, on top of T1.2's seam."""
    built = []

    def build(*args, **kwargs):
        built.append(args)
        return fake_nouns

    monkeypatch.setattr(german_nouns.lookup, "Nouns", build)
    return built


def test_importing_main_loads_nothing(
    monkeypatch, load_main, fake_spacy, fake_http, fake_claude, nouns_built
):
    """Audit #13: today `import main` loads the 650 MB model. It must load in the lifespan."""
    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_KEY)
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    fake_spacy.fail_on_load = True

    main = load_main()

    assert main.app is not None
    assert fake_spacy.loads == []
    assert nouns_built == []
    assert fake_http.clients == []
    assert fake_claude.clients == []


@pytest.fixture
def tracked_clients(monkeypatch, fake_http, fake_claude):
    """Every httpx.AsyncClient and AsyncAnthropic built, so a test can check reuse and closing."""
    http_base = make_async_client_class(fake_http)
    claude_base = make_anthropic_class(fake_claude)
    built = {"http": [], "claude": []}

    class TrackedAsyncClient(http_base):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            built["http"].append(self)

    class TrackedAnthropic(claude_base):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.closed = False
            built["claude"].append(self)

        async def close(self):
            self.closed = True

    monkeypatch.setattr(httpx, "AsyncClient", TrackedAsyncClient)
    monkeypatch.setattr(anthropic, "AsyncAnthropic", TrackedAnthropic)
    return built


def three_pairs():
    return [{"de": f"Das Kind spielt {i}.", "en": f"Synthetic {i}."} for i in range(3)]


def test_lifespan_loads_once_and_shares_one_http_client(
    monkeypatch, load_main, fake_spacy, fake_http, nouns_built, tracked_clients
):
    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_KEY)

    def handler(request):
        if request.url.host == "de.wiktionary.org":
            return httpx.Response(200, json=WIKI_JSON)
        return httpx.Response(200, json={"translations": [{"text": "The child plays"}]})

    fake_http.handler = handler
    main = load_main()
    with TestClient(main.app) as client:
        for _ in range(2):
            assert (
                client.get("/translate", params={"text": "Das Kind"}).status_code == 200
            )
            assert (
                client.get("/paradigm", params={"spelling": "spielt"}).json()["type"]
                == "verb"
            )
            assert (
                client.get("/word-info", params={"spelling": "Kind"}).status_code == 200
            )

    # Two DeepL calls, and one Wiktionary call: R9 (T5.1) caches `spielen` after the first.
    assert sorted(r.url.host for r in fake_http.requests) == [
        "api-free.deepl.com",
        "api-free.deepl.com",
        "de.wiktionary.org",
    ]
    assert fake_spacy.loads == ["de_core_news_md"]
    assert len(nouns_built) == 1
    assert len(tracked_clients["http"]) == 1, (
        f"{len(tracked_clients['http'])} httpx.AsyncClient instances for 3 upstream calls; "
        "R12 wants one, opened at startup"
    )
    assert all(c.is_closed for c in tracked_clients["http"]), "not closed at shutdown"


def test_lifespan_shares_one_claude_client(
    monkeypatch, load_main, fake_claude, tracked_clients
):
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    fake_claude.reply(claude_message(examples_text_block(three_pairs())))
    main = load_main()
    with TestClient(main.app) as client:
        for _ in range(2):
            body = client.get("/examples", params={"text": "Das Kind spielt"}).json()
            assert body == {"examples": three_pairs(), "query": "Das Kind spielt"}

    assert len(fake_claude.calls) == 2
    assert [c.get("api_key") for c in fake_claude.clients] == [CLAUDE_KEY], (
        f"{len(fake_claude.clients)} AsyncAnthropic clients for 2 calls; R12 wants one"
    )
    assert all(c.closed for c in tracked_clients["claude"]), "not closed at shutdown"


def test_lifespan_claude_client_fails_within_the_8s_budget(
    monkeypatch, load_main, fake_claude
):
    """design.md "Failure modes": a slow Anthropic gives the `*_unavailable` code after 8 s, like
    DeepL. The SDK defaults (600 s, two retries) would hold a request for up to 1800 s."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    main = load_main()
    with TestClient(main.app):
        pass
    [kwargs] = fake_claude.clients
    assert "timeout" in kwargs, "the owned Claude client uses the SDK's 600 s timeout"
    assert httpx.Timeout(kwargs["timeout"]) == httpx.Timeout(8.0)
    assert kwargs.get("max_retries") == 0, (
        f"max_retries={kwargs.get('max_retries')!r}: the SDK default of 2 retries multiplies the budget"
    )


def test_lifespan_builds_no_claude_client_without_a_key(
    load_main, fake_claude, tracked_clients
):
    main = load_main()
    with TestClient(main.app) as client:
        body = client.get("/examples", params={"text": "Das Kind spielt"}).json()
    assert body == {"examples": [], "query": "Das Kind spielt", "error": "no_key"}
    assert fake_claude.clients == []


# ── create_app with injected objects ─────────────────────────────────────────


def test_create_app_uses_injected_objects_as_they_are(
    monkeypatch, load_main, fake_spacy, fake_nlp, fake_http, fake_claude, nouns_built
):
    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_KEY)
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    fake_spacy.fail_on_load = True
    fake_http.respond(json={"translations": [{"text": "The child plays"}]})
    fake_claude.reply(claude_message(examples_text_block(three_pairs())))
    http = httpx.AsyncClient(timeout=8.0)  # the seam's recording client
    claude = anthropic.AsyncAnthropic(api_key=CLAUDE_KEY)  # the seam's fake
    nouns = FakeNouns(
        {
            "Kind": [entry("m", nominativ_singular="Kind")]
        }  # unlike the default table: Masculine
    )
    fake_nlp.analyses["Kind"] = [FakeToken("Kind", "Kind", "NOUN")]

    create_app = importlib.import_module("rules.app").create_app
    app = create_app(nlp=fake_nlp, nouns=nouns, http=http, claude=claude)
    with TestClient(app) as client:
        assert client.get("/word-info", params={"spelling": "Kind"}).status_code == 200
        assert client.get("/paradigm", params={"spelling": "Kind"}).json()[
            "gender"
        ] == ("Masculine")
        assert client.get("/translate", params={"text": "Das Kind"}).json() == {
            "translation": "The child plays",
            "error": None,
        }
        assert (
            client.get("/examples", params={"text": "Das Kind spielt"}).status_code
            == 200
        )

    assert fake_spacy.loads == []
    assert nouns_built == []
    assert len(fake_nlp.calls) == 2
    assert len(fake_http.clients) == 1, (
        "built its own httpx.AsyncClient beside the injected one"
    )
    assert len(fake_http.requests) == 1
    assert len(fake_claude.clients) == 1, (
        "built its own AsyncAnthropic beside the injected one"
    )
    assert len(fake_claude.calls) == 1
