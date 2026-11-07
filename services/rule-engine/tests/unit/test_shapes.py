"""R15: the success and `no_key` response shapes the apps read (plan.md, T2.1).

Characterization of today's behaviour, through T1.2's seam (tests/unit/conftest.py): these pass
against T1.3's `main.py` and must keep passing, unchanged, after T2.3 splits it into `rules/`.
T1.2 pins the degraded shapes; this file pins the rest:

- `/word-info`: `{ spelling, tokens: [{ text, lemma, pos, features }] }`, or 422 with no tokens.
- `/paradigm`: `{ type: "noun" | "verb" | "unsupported", ... }` or `{ error }`.
- `/translate`: `{ translation, error }`.
- `/examples`: `{ examples: [{ de, en }], query }`, with `error` when degraded.

Plus the outbound requests that produce them (Wiktionary's User-Agent, DeepL's host and auth,
Claude's model id), because moving those calls onto shared clients (R12) is where they get lost.

The [PROPERTY] half of R15 runs here over generated fake analyses and texts; T7 runs it again
against the real model. All data is synthetic.
"""

import json
import string
import urllib.parse

import httpx
import pytest
from fakes import FakeMorph, FakeToken, claude_message, examples_text_block
from hypothesis import given, settings
from hypothesis import strategies as st

DEEPL_FREE_KEY = "synthetic-deepl-key:fx"
DEEPL_PRO_KEY = "synthetic-deepl-pro-key"
CLAUDE_KEY = "synthetic-anthropic-key"
CLAUDE_MODEL = "claude-haiku-4-5-20251001"  # today's id; R10's default
WIKIMEDIA_UA = "GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; webmaster@ufl.edu) httpx"
CASES = {"Nominative", "Accusative", "Dative", "Genitive"}
PERSONS = {"ich", "du", "er/sie/es", "wir", "ihr", "sie/Sie"}
TOKEN_KEYS = {"text", "lemma", "pos", "features"}
NOUN_KEYS = {"type", "lemma", "gender", "singular", "plural"}
VERB_KEYS = {"type", "lemma", "partizip_ii", "hilfsverb", "present", "simple_past"}
UNSUPPORTED_KEYS = {"type", "lemma", "pos"}
VERB_ERRORS = {
    "wiktionary_unavailable",
    "no_conjugation_template",
    "incomplete_template",
}

# A synthetic Wiktionary page for a -t stem verb ("arbeiten"), so the plural heuristics show.
ARBEITEN_WIKITEXT = """== arbeiten ({{Sprache|Deutsch}}) ==
{{Deutsch Verb Übersicht
|Präsens_ich=arbeite
|Präsens_du=arbeitest
|Präsens_er, sie, es=arbeitet
|Präteritum_ich=arbeitete
|Partizip II=gearbeitet
|Hilfsverb=haben
}}
"""
NO_TEMPLATE_WIKITEXT = (
    "== arbeiten ({{Sprache|Deutsch}}) ==\nSynthetic page, no template.\n"
)
INCOMPLETE_WIKITEXT = """{{Deutsch Verb Übersicht
|Präsens_ich=arbeite
|Partizip II=gearbeitet
}}
"""


def wiki_json(wikitext: str) -> dict:
    page = {"title": "arbeiten", "revisions": [{"slots": {"main": {"*": wikitext}}}]}
    return {"query": {"pages": {"4242": page}}}


@pytest.fixture
def analyses(fake_nlp):
    """Register synthetic analyses with the fake nlp: `analyses["text"] = [FakeToken(...)]`."""
    return fake_nlp.analyses


def assert_str_dict(value, keys=None):
    assert isinstance(value, dict)
    assert all(isinstance(k, str) and isinstance(v, str) for k, v in value.items()), (
        value
    )
    if keys is not None:
        assert set(value) == keys


# ── /word-info ───────────────────────────────────────────────────────────────


def test_word_info_success_shape(rule_engine, analyses):
    spelling = "Das Kind spielt ."
    analyses[spelling] = [
        FakeToken(
            "Das",
            "der",
            "DET",
            FakeMorph(
                {"Definite": "Def", "Gender": "Neut", "Case": "Nom", "Number": "Sing"}
            ),
        ),
        FakeToken(
            "Kind", "Kind", "NOUN", FakeMorph({"Gender": "Neut", "Number": "Sing"})
        ),
        FakeToken(" ", " ", "SPACE"),  # whitespace-only text is dropped
        FakeToken(
            "spielt", "spielen", "VERB", FakeMorph({"Tense": "Pres", "Person": "3"})
        ),
        FakeToken(".", ".", "PUNCT"),  # punctuation is dropped
    ]
    with rule_engine() as client:
        resp = client.get("/word-info", params={"spelling": spelling})

    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == {"spelling", "tokens"}
    assert body["spelling"] == spelling
    for token in body["tokens"]:
        assert set(token) == TOKEN_KEYS
        assert all(isinstance(token[k], str) for k in ("text", "lemma", "pos"))
        assert_str_dict(token["features"])
    assert body["tokens"] == [
        {
            "text": "Das",
            "lemma": "der",
            "pos": "Article",
            "features": {
                "Definite": "Definite",
                "Gender": "Neuter",
                "Case": "Nominative",
                "Number": "Singular",
            },
        },
        {
            "text": "Kind",
            "lemma": "Kind",
            "pos": "Noun",
            "features": {"Gender": "Neuter", "Number": "Singular"},
        },
        {
            "text": "spielt",
            "lemma": "spielen",
            "pos": "Verb",
            "features": {"Tense": "Present", "Person": "3rd"},
        },
    ]


@pytest.mark.parametrize(
    ("spelling", "tokens"),
    [
        (".", [FakeToken(".", ".", "PUNCT")]),
        ("  ", [FakeToken("  ", "  ", "SPACE")]),
        ("?!", []),
    ],
    ids=["punctuation", "whitespace", "no-tokens"],
)
def test_word_info_no_analysable_tokens_is_422(rule_engine, analyses, spelling, tokens):
    analyses[spelling] = tokens
    with rule_engine() as client:
        resp = client.get("/word-info", params={"spelling": spelling})
    assert resp.status_code == 422
    assert "tokens" not in resp.json()


# ── /paradigm ────────────────────────────────────────────────────────────────


def test_paradigm_noun_shape(rule_engine, fake_http):
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "Kind"})

    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == NOUN_KEYS
    assert_str_dict(body["singular"], CASES)
    assert_str_dict(body["plural"], CASES)
    assert body == {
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
    assert fake_http.requests == []  # nouns are local


def test_paradigm_noun_not_in_the_table_is_not_found(rule_engine, analyses, fake_http):
    analyses["Quatschwort"] = [FakeToken("Quatschwort", "Quatschwort", "NOUN")]
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "Quatschwort"})
    assert resp.status_code == 200
    assert resp.json() == {"error": "not_found"}
    assert fake_http.requests == []


def test_paradigm_verb_shape(rule_engine, analyses, fake_http):
    analyses["arbeitet"] = [FakeToken("arbeitet", "arbeiten", "VERB")]
    fake_http.respond(json=wiki_json(ARBEITEN_WIKITEXT))
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "arbeitet"})

    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == VERB_KEYS
    assert_str_dict(body["present"], PERSONS)
    assert_str_dict(body["simple_past"], PERSONS)
    assert body == {
        "type": "verb",
        "lemma": "arbeiten",
        "partizip_ii": "gearbeitet",
        "hilfsverb": "haben",
        "present": {
            "ich": "arbeite",
            "du": "arbeitest",
            "er/sie/es": "arbeitet",
            "wir": "arbeiten",
            "ihr": "arbeitet",
            "sie/Sie": "arbeiten",
        },
        "simple_past": {
            "ich": "arbeitete",
            "du": "arbeitetest",
            "er/sie/es": "arbeitete",
            "wir": "arbeiteten",
            "ihr": "arbeitetet",
            "sie/Sie": "arbeiteten",
        },
    }


def test_paradigm_verb_request_identifies_the_app_to_wikimedia(
    rule_engine, analyses, fake_http
):
    """Wikimedia rejects generic user agents with a 403. A shared client (R12) must still send it."""
    analyses["arbeitet"] = [FakeToken("arbeitet", "arbeiten", "VERB")]
    fake_http.respond(json=wiki_json(ARBEITEN_WIKITEXT))
    with rule_engine() as client:
        client.get("/paradigm", params={"spelling": "arbeitet"})

    [request] = fake_http.requests
    assert request.method == "GET"
    assert request.url.host == "de.wiktionary.org"
    assert request.url.path == "/w/api.php"
    assert request.headers["user-agent"] == WIKIMEDIA_UA
    assert dict(request.url.params) == {
        "action": "query",
        "prop": "revisions",
        "rvprop": "content",
        "rvslots": "main",
        "titles": "arbeiten",
        "format": "json",
    }


def test_paradigm_aux_goes_to_wiktionary_too(rule_engine, fake_http):
    """`ist` is tagged AUX (lemma `sein`), whose plural is irregular."""
    wikitext = ARBEITEN_WIKITEXT.replace(
        "arbeite", "XX"
    )  # any complete template will do
    fake_http.respond(json=wiki_json(wikitext))
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "ist"})
    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == VERB_KEYS
    assert body["lemma"] == "sein"
    assert body["present"]["wir"] == "sind"
    assert body["present"]["ihr"] == "seid"
    assert body["present"]["sie/Sie"] == "sind"
    assert [r.url.params["titles"] for r in fake_http.requests] == ["sein"]


@pytest.mark.parametrize(
    ("wikitext", "error"),
    [
        (NO_TEMPLATE_WIKITEXT, "no_conjugation_template"),
        (INCOMPLETE_WIKITEXT, "incomplete_template"),
    ],
    ids=["no-template", "incomplete-template"],
)
def test_paradigm_verb_without_a_usable_template_is_an_error_shape(
    rule_engine, analyses, fake_http, wikitext, error
):
    analyses["arbeitet"] = [FakeToken("arbeitet", "arbeiten", "VERB")]
    fake_http.respond(json=wiki_json(wikitext))
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "arbeitet"})
    assert resp.status_code == 200
    assert resp.json() == {"error": error}


def test_paradigm_unsupported_shape(rule_engine, fake_http):
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "und"})
    assert resp.status_code == 200
    assert resp.json() == {"type": "unsupported", "lemma": "und", "pos": "Conjunction"}
    assert fake_http.requests == []


def test_paradigm_uses_the_first_analysable_token(rule_engine, analyses, fake_http):
    analyses["... Kind spielt"] = [
        FakeToken("...", "...", "PUNCT"),
        FakeToken("Kind", "Kind", "NOUN"),
        FakeToken("spielt", "spielen", "VERB"),
    ]
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": " ... Kind spielt "})
    assert resp.status_code == 200
    assert resp.json()["type"] == "noun"
    assert fake_http.requests == []


def test_paradigm_no_analysable_tokens_is_422(rule_engine, analyses):
    analyses["."] = [FakeToken(".", ".", "PUNCT")]
    with rule_engine() as client:
        resp = client.get("/paradigm", params={"spelling": "."})
    assert resp.status_code == 422


# ── /translate ───────────────────────────────────────────────────────────────


def deepl_handler(request: httpx.Request) -> httpx.Response:
    """Echo the submitted text back, so a test can tell which text reached DeepL."""
    form = urllib.parse.parse_qs(request.content.decode(), keep_blank_values=True)
    return httpx.Response(
        200, json={"translations": [{"text": "EN:" + form["text"][0]}]}
    )


@pytest.mark.parametrize(
    ("key", "host"),
    [(DEEPL_FREE_KEY, "api-free.deepl.com"), (DEEPL_PRO_KEY, "api.deepl.com")],
    ids=["free-key", "pro-key"],
)
def test_translate_success_shape(monkeypatch, rule_engine, fake_http, key, host):
    monkeypatch.setenv("DEEPL_API_KEY", key)
    fake_http.handler = deepl_handler
    with rule_engine() as client:
        resp = client.get("/translate", params={"text": "Das Kind spielt"})

    assert resp.status_code == 200
    assert resp.json() == {"translation": "EN:Das Kind spielt", "error": None}

    [request] = fake_http.requests
    assert request.method == "POST"
    assert request.url.host == host
    assert request.url.path == "/v2/translate"
    assert request.headers["authorization"] == f"DeepL-Auth-Key {key}"
    form = urllib.parse.parse_qs(request.content.decode())
    assert form == {
        "text": ["Das Kind spielt"],
        "source_lang": ["DE"],
        "target_lang": ["EN"],
    }
    assert fake_http.clients, "DeepL was called without an httpx.AsyncClient"
    for kwargs in fake_http.clients:
        assert httpx.Timeout(kwargs["timeout"]) == httpx.Timeout(8.0)


def test_translate_no_key_shape(rule_engine, fake_http):
    with rule_engine() as client:
        resp = client.get("/translate", params={"text": "Das Kind spielt"})
    assert resp.status_code == 200
    assert resp.json() == {"translation": None, "error": "no_key"}
    assert fake_http.requests == []


# ── /examples ────────────────────────────────────────────────────────────────


def three_pairs(query: str) -> list[dict]:
    return [
        {"de": f"{query} heute {i}.", "en": f"Synthetic translation {i}."}
        for i in range(3)
    ]


def test_examples_success_shape(monkeypatch, rule_engine, fake_claude):
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    query = "Das Kind spielt"
    fake_claude.reply(claude_message(examples_text_block(three_pairs(query))))
    with rule_engine() as client:
        resp = client.get("/examples", params={"text": query})

    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == {"examples", "query"}
    assert body["query"] == query
    assert len(body["examples"]) == 3
    for pair in body["examples"]:
        assert_str_dict(pair, {"de", "en"})
    assert body["examples"] == three_pairs(query)

    [call] = fake_claude.calls
    assert call["model"] == CLAUDE_MODEL
    assert query in json.dumps(call["messages"], ensure_ascii=False)
    assert [c.get("api_key") for c in fake_claude.clients] == [CLAUDE_KEY]


def test_examples_no_key_shape(rule_engine, fake_claude):
    with rule_engine() as client:
        resp = client.get("/examples", params={"text": "Das Kind spielt"})
    assert resp.status_code == 200
    assert resp.json() == {
        "examples": [],
        "query": "Das Kind spielt",
        "error": "no_key",
    }
    assert fake_claude.calls == []
    assert fake_claude.clients == []  # no key, no client


# ── R15 [PROPERTY], over the fakes ───────────────────────────────────────────

POS_TAGS = [
    "NOUN",
    "PROPN",
    "VERB",
    "AUX",
    "ADJ",
    "ADV",
    "DET",
    "ADP",
    "PRON",
    "CCONJ",
    "SCONJ",
    "PART",
    "NUM",
    "INTJ",
    "SYM",
    "X",
    "SPACE",
    "PUNCT",
]
FEATURE_KEYS = [
    "Gender",
    "Case",
    "Number",
    "Tense",
    "Person",
    "Mood",
    "VerbForm",
    "Definite",
]
RAW_VALUES = [
    "Masc",
    "Fem",
    "Neut",
    "Nom",
    "Acc",
    "Dat",
    "Gen",
    "Sing",
    "Plur",
    "Pres",
    "Past",
]
RAW_VALUES += ["1", "2", "3", "Ind", "Sub", "Imp", "Fin", "Inf", "Part", "Def", "Voc"]
LETTERS = string.ascii_letters + "äöüÄÖÜß"
WORDISH = LETTERS + " .,;:!?-'\"()\t"
# Free text for /translate and /examples: anything URL-encodable, minus surrogates and controls.
FREE_TEXT = st.text(
    alphabet=st.characters(codec="utf-8", exclude_categories=("Cs", "Cc")),
    min_size=1,
    max_size=40,
)
PROPERTY = settings(max_examples=60, deadline=None)

fake_tokens = st.lists(
    st.builds(
        FakeToken,
        text=st.text(alphabet=WORDISH, max_size=10),
        lemma_=st.one_of(st.just("Kind"), st.text(alphabet=WORDISH, max_size=10)),
        pos_=st.sampled_from(POS_TAGS),
        morph=st.dictionaries(
            st.sampled_from(FEATURE_KEYS),
            st.one_of(
                st.sampled_from(RAW_VALUES), st.text(alphabet=LETTERS, min_size=1)
            ),
        ).map(FakeMorph),
    ),
    max_size=5,
)
spellings = st.text(alphabet=WORDISH, min_size=1, max_size=30)
wiktionary_answers = st.sampled_from(
    [
        httpx.Response(200, json=wiki_json(ARBEITEN_WIKITEXT)),
        httpx.Response(200, json=wiki_json(NO_TEMPLATE_WIKITEXT)),
        httpx.Response(200, json=wiki_json(INCOMPLETE_WIKITEXT)),
        httpx.Response(503, text="synthetic outage"),
    ]
)


class EveryText(dict):
    """An `analyses` table that answers every text with the same tokens."""

    def __init__(self, tokens):
        super().__init__()
        self.tokens = tokens

    def __contains__(self, text):
        return True

    def __getitem__(self, text):
        return self.tokens


def analysable(tokens):
    return [t for t in tokens if t.pos_ != "PUNCT" and t.text.strip()]


def test_property_word_info_keeps_its_shape(rule_engine, fake_nlp):
    with rule_engine() as client:

        @PROPERTY
        @given(spelling=spellings, tokens=fake_tokens)
        def check(spelling, tokens):
            fake_nlp.analyses = EveryText(tokens)
            resp = client.get("/word-info", params={"spelling": spelling})
            kept = analysable(tokens)
            if not kept:
                assert resp.status_code == 422
                return
            assert resp.status_code == 200, resp.text
            body = resp.json()
            assert set(body) == {"spelling", "tokens"}
            assert body["spelling"] == spelling
            assert len(body["tokens"]) == len(kept)
            for token, source in zip(body["tokens"], kept, strict=True):
                assert set(token) == TOKEN_KEYS
                assert token["text"] == source.text
                assert token["lemma"] == source.lemma_
                assert isinstance(token["pos"], str)
                assert token["pos"]
                assert_str_dict(token["features"])
                assert set(token["features"]) <= set(source.morph._features)

        check()


def test_property_paradigm_keeps_its_shape(rule_engine, fake_nlp, fake_http):
    with rule_engine() as client:

        @PROPERTY
        @given(spelling=spellings, tokens=fake_tokens, answer=wiktionary_answers)
        def check(spelling, tokens, answer):
            fake_nlp.analyses = EveryText(tokens)
            fake_http.handler = lambda request: answer
            resp = client.get("/paradigm", params={"spelling": spelling})
            kept = analysable(tokens)
            if not kept:
                assert resp.status_code == 422
                return
            assert resp.status_code == 200, resp.text
            body = resp.json()
            pos = kept[0].pos_
            if set(body) == {"error"}:
                expected = VERB_ERRORS if pos in ("VERB", "AUX") else {"not_found"}
                assert pos in ("VERB", "AUX", "NOUN")
                assert body["error"] in expected
            elif pos in ("VERB", "AUX"):
                assert set(body) == VERB_KEYS
                assert body["type"] == "verb"
                assert body["lemma"] == kept[0].lemma_
                assert_str_dict(body["present"], PERSONS)
                assert_str_dict(body["simple_past"], PERSONS)
            elif pos == "NOUN":
                assert set(body) == NOUN_KEYS
                assert body["type"] == "noun"
                assert_str_dict(body["singular"], CASES)
                assert_str_dict(body["plural"], CASES)
            else:
                assert set(body) == UNSUPPORTED_KEYS
                assert body["type"] == "unsupported"
                assert body["lemma"] == kept[0].lemma_
                assert isinstance(body["pos"], str)

        check()


def test_property_no_key_shapes_for_any_text(rule_engine, fake_http, fake_claude):
    with rule_engine() as client:

        @PROPERTY
        @given(text=FREE_TEXT)
        def check(text):
            resp = client.get("/translate", params={"text": text})
            assert resp.status_code == 200
            assert resp.json() == {"translation": None, "error": "no_key"}
            resp = client.get("/examples", params={"text": text})
            assert resp.status_code == 200
            assert resp.json() == {"examples": [], "query": text, "error": "no_key"}

        check()
    assert fake_http.requests == []
    assert fake_claude.calls == []


def test_property_translate_success_shape_for_any_text(
    monkeypatch, rule_engine, fake_http
):
    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_FREE_KEY)
    fake_http.handler = deepl_handler
    with rule_engine() as client:

        @PROPERTY
        @given(text=FREE_TEXT)
        def check(text):
            resp = client.get("/translate", params={"text": text})
            assert resp.status_code == 200
            assert resp.json() == {"translation": "EN:" + text, "error": None}

        check()


def test_property_examples_success_shape_for_any_text(
    monkeypatch, rule_engine, fake_claude
):
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    with rule_engine() as client:

        @PROPERTY
        @given(text=FREE_TEXT)
        def check(text):
            fake_claude.reply(claude_message(examples_text_block(three_pairs(text))))
            resp = client.get("/examples", params={"text": text})
            assert resp.status_code == 200
            assert resp.json() == {"examples": three_pairs(text), "query": text}

        check()
