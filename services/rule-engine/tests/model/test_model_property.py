"""R15 [PROPERTY] with the real model: for any spelling, `/word-info` and `/paradigm` answer 200
with the documented shape (design.md, "Endpoint contracts") or 422. Never a 500.

Strings are drawn from letters, umlauts, ß, punctuation and whitespace, at every length from empty
to past R5's 100-character limit, plus sequences of real German words so the noun, verb and
unsupported branches all run. The `@example`s pin the edge cases on every run, CI's derandomized
one included.
"""

import string

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

pytestmark = pytest.mark.model

LIMIT = 100  # MAX_SPELLING_LEN's default (R5)

LETTERS = string.ascii_letters + "äöüÄÖÜß"
PUNCTUATION = string.punctuation + "„“‚‘«»…–—"
WHITESPACE = " \t\n\r "
ALPHABET = LETTERS + PUNCTUATION + WHITESPACE
WORDS = (
    "Kind",
    "spielt",
    "Das",
    "Haus",
    "Häuser",
    "ist",
    "schnell",
    "über",
    "und",
    "Straße",
    "groß",
    "Mädchen",
    "Ärger",
    "läuft",
    "Fuß",
    "gehen",
    "wir",
    "mit",
    "dem",
    "Hund",
)

spellings = st.one_of(
    st.text(ALPHABET, max_size=20),
    st.text(ALPHABET, min_size=LIMIT - 5, max_size=LIMIT + 30),
    st.text(PUNCTUATION + WHITESPACE, max_size=12),
    st.lists(st.sampled_from(WORDS), min_size=1, max_size=6).map(" ".join),
    st.lists(st.sampled_from(WORDS), min_size=20, max_size=30).map(" ".join),
)

TOKEN_KEYS = {"text", "lemma", "pos", "features"}
FEATURE_NAMES = {
    "Gender",
    "Case",
    "Number",
    "Tense",
    "Person",
    "Mood",
    "VerbForm",
    "Definite",
}
CASES = {"Nominative", "Accusative", "Dative", "Genitive"}
PERSONS = {"ich", "du", "er/sie/es", "wir", "ihr", "sie/Sie"}
NOUN_KEYS = {"type", "lemma", "gender", "singular", "plural"}
VERB_KEYS = {"type", "lemma", "partizip_ii", "hilfsverb", "present", "simple_past"}
UNSUPPORTED_KEYS = {"type", "lemma", "pos"}
PARADIGM_ERRORS = {
    "not_found",
    "wiktionary_unavailable",
    "no_conjugation_template",
    "incomplete_template",
}


def must_be_rejected(spelling: str) -> bool:
    """R5 and the 1-character minimum: these are a 422 whatever the model says."""
    return len(spelling) > LIMIT or not spelling.strip()


def str_dict(value, keys=None) -> bool:
    return (
        isinstance(value, dict)
        and all(isinstance(k, str) and isinstance(v, str) for k, v in value.items())
        and (keys is None or set(value) == keys)
    )


def assert_word_info_shape(body, spelling):
    assert set(body) == {"spelling", "tokens"}, body
    assert body["spelling"] == spelling
    assert isinstance(body["tokens"], list) and body["tokens"], body
    for tok in body["tokens"]:
        assert set(tok) == TOKEN_KEYS, tok
        assert all(isinstance(tok[k], str) for k in ("text", "lemma", "pos")), tok
        assert tok["text"].strip(), tok
        assert str_dict(tok["features"]) and set(tok["features"]) <= FEATURE_NAMES, tok


def assert_paradigm_shape(body):
    assert isinstance(body, dict), body
    if "error" in body:
        assert set(body) == {"error"} and body["error"] in PARADIGM_ERRORS, body
        return
    kind = body.get("type")
    if kind == "noun":
        assert set(body) == NOUN_KEYS, body
        assert isinstance(body["lemma"], str) and isinstance(body["gender"], str), body
        assert str_dict(body["singular"], CASES) and str_dict(body["plural"], CASES), (
            body
        )
    elif kind == "verb":
        assert set(body) == VERB_KEYS, body
        assert str_dict(body["present"], PERSONS), body
        assert str_dict(body["simple_past"], PERSONS), body
    else:
        assert kind == "unsupported", body
        assert set(body) == UNSUPPORTED_KEYS, body
        assert isinstance(body["lemma"], str) and isinstance(body["pos"], str), body


# The function-scoped fixtures this test sees are tests/conftest.py's autouse env isolation and
# socket guard. Both are patches that should hold for the whole property, not reset per example,
# which is exactly what running them once per test does; hence the suppressed health check.
@settings(
    max_examples=400,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture],
)
@given(spelling=spellings)
@example(spelling="")  # empty
@example(spelling=" \t\n  ")  # empty after strip
@example(spelling=("Das Kind spielt im Haus. " * 4)[:LIMIT])  # exactly at the limit
@example(spelling=("Das Kind spielt im Haus. " * 4)[:LIMIT] + "s")  # limit + 1
@example(spelling="ä" * (LIMIT + 1))  # limit + 1, one umlaut code point each
@example(spelling="?!… „“ —")  # punctuation only
@example(spelling="spielt")  # a verb, answered by the stub
@example(spelling="läuft")  # a verb the stub has no page for
@example(spelling="Kind")  # a noun
@example(spelling="schnell")  # an unsupported POS (adverb)
@example(spelling="ß")  # a lone ß (tagged X by the model)
def test_spelling_routes_answer_200_with_the_documented_shape_or_422(client, spelling):
    for route, check in (
        ("/word-info", lambda body: assert_word_info_shape(body, spelling)),
        ("/paradigm", assert_paradigm_shape),
    ):
        r = client.get(route, params={"spelling": spelling})

        assert r.status_code in (200, 422), (route, spelling, r.status_code, r.text)
        if must_be_rejected(spelling):
            assert r.status_code == 422, (route, spelling, r.text)
        if r.status_code == 200:
            check(r.json())
        else:
            assert "detail" in r.json(), (route, r.text)
