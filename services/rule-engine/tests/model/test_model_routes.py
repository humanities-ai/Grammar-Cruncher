"""R2, R5 and R15 against the real de_core_news_md model and german_nouns table (R16).

Expected analyses are what the pinned model (de_core_news_md 3.8.0, sha256 in requirements.txt)
gives; a model upgrade that changes them should fail here and be looked at.
"""

import german_nouns.lookup
import pytest
import spacy
from fastapi.testclient import TestClient
from wikistub import STUB_LEMMA, WIKTIONARY_HOST

from rules.app import create_app

pytestmark = pytest.mark.model

TOKEN_KEYS = {"text", "lemma", "pos", "features"}
UA = "GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; webmaster@ufl.edu) httpx"

# 100 characters exactly (R5's default MAX_SPELLING_LEN), and one more.
AT_LIMIT = ("Das Kind spielt im Haus. " * 4)[:100]
OVER_LIMIT = AT_LIMIT + "s"


# ── R2: /healthz ─────────────────────────────────────────────────────────────


def test_healthz_is_503_on_an_app_whose_lifespan_has_not_run(
    monkeypatch, dev_settings, wiki
):
    def forbidden(*args, **kwargs):
        raise AssertionError(
            "an unstarted app must not load the model or the noun table"
        )

    monkeypatch.setattr(spacy, "load", forbidden)
    monkeypatch.setattr(german_nouns.lookup, "Nouns", forbidden)
    app = create_app(dev_settings, http=wiki.client())

    unstarted = TestClient(app)  # no `with`: the lifespan never runs
    r = unstarted.get("/healthz")

    assert r.status_code == 503
    assert r.json() == {"ok": False}
    assert not hasattr(app.state, "nlp")


def test_healthz_is_200_once_the_model_and_nouns_have_loaded(client, wiki):
    before = len(wiki.requests)

    r = client.get("/healthz")

    assert r.status_code == 200
    assert r.json() == {"ok": True}
    assert len(wiki.requests) == before, "/healthz must make no outbound call"


# ── R15: real tokens ─────────────────────────────────────────────────────────


def test_word_info_kind_is_a_neuter_noun(client):
    r = client.get("/word-info", params={"spelling": "Kind"})

    assert r.status_code == 200
    assert r.json() == {
        "spelling": "Kind",
        "tokens": [
            {
                "text": "Kind",
                "lemma": "Kind",
                "pos": "Noun",
                "features": {
                    "Gender": "Neuter",
                    "Case": "Nominative",
                    "Number": "Singular",
                },
            }
        ],
    }


def test_paradigm_kind_is_the_neuter_noun_table(client):
    r = client.get("/paradigm", params={"spelling": "Kind"})

    assert r.status_code == 200
    assert r.json() == {
        "type": "noun",
        "lemma": "Kind",
        "gender": "Neuter",
        "singular": {
            "Nominative": "das Kind",
            "Accusative": "das Kind",
            "Dative": "dem Kind",
            "Genitive": "des Kindes",
        },
        "plural": {
            "Nominative": "die Kinder",
            "Accusative": "die Kinder",
            "Dative": "den Kindern",
            "Genitive": "der Kinder",
        },
    }


def test_word_info_spielt_is_a_finite_verb_with_lemma_spielen(client):
    r = client.get("/word-info", params={"spelling": "spielt"})

    assert r.status_code == 200
    assert r.json() == {
        "spelling": "spielt",
        "tokens": [
            {
                "text": "spielt",
                "lemma": "spielen",
                "pos": "Verb",
                "features": {
                    "Tense": "Present",
                    "Person": "3rd",
                    "Number": "Singular",
                    "Mood": "Indicative",
                    "VerbForm": "Finite",
                },
            }
        ],
    }


def test_paradigm_spielt_comes_from_the_stubbed_wiktionary_page(client, wiki):
    r = client.get("/paradigm", params={"spelling": "spielt"})

    assert r.status_code == 200
    assert r.json() == {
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
    # The page was asked of the stub, as Wikimedia's robot policy wants it asked. (The app caches
    # by lemma, so an earlier test in this session may have made this request; one is enough.)
    fetched = [rq for rq in wiki.requests if rq.url.params.get("titles") == STUB_LEMMA]
    assert fetched, "the verb paradigm did not come from the stub"
    assert all(rq.url.host == WIKTIONARY_HOST for rq in fetched)
    assert all(rq.headers["User-Agent"] == UA for rq in fetched)


def test_word_info_das_kind_spielt_gives_three_tokens_with_r15_keys(client):
    r = client.get("/word-info", params={"spelling": "Das Kind spielt"})

    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"spelling", "tokens"}
    assert body["spelling"] == "Das Kind spielt"
    tokens = body["tokens"]
    assert len(tokens) == 3
    for tok in tokens:
        assert set(tok) == TOKEN_KEYS
        assert all(isinstance(tok[k], str) for k in ("text", "lemma", "pos"))
        assert isinstance(tok["features"], dict)
    assert [(t["text"], t["lemma"], t["pos"]) for t in tokens] == [
        ("Das", "der", "Article"),
        ("Kind", "Kind", "Noun"),
        ("spielt", "spielen", "Verb"),
    ]


def test_paradigm_of_an_adverb_is_unsupported(client):
    r = client.get("/paradigm", params={"spelling": "schnell"})

    assert r.status_code == 200
    assert r.json() == {"type": "unsupported", "lemma": "schnell", "pos": "Adverb"}


# ── R5: the spelling limit ───────────────────────────────────────────────────


@pytest.mark.parametrize("route", ["/word-info", "/paradigm"])
def test_a_spelling_at_the_limit_is_analysed(client, route):
    assert len(AT_LIMIT) == 100

    r = client.get(route, params={"spelling": AT_LIMIT})

    assert r.status_code == 200


@pytest.mark.parametrize("route", ["/word-info", "/paradigm"])
def test_a_spelling_of_101_characters_is_422_with_no_outbound_call(client, wiki, route):
    assert len(OVER_LIMIT) == 101
    before = len(wiki.requests)

    r = client.get(route, params={"spelling": OVER_LIMIT})

    assert r.status_code == 422
    assert len(wiki.requests) == before
