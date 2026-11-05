import json
import os
import re
import urllib.parse

import anthropic
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query

load_dotenv()
import httpx
import spacy
from fastapi.middleware.cors import CORSMiddleware
from german_nouns.lookup import Nouns

app = FastAPI(title="GC Rule Engine")

# Upstream failures that degrade to a fallback shape; anything else is a bug and
# propagates to FastAPI's generic 500. ValueError covers JSON decoding; KeyError,
# IndexError and TypeError cover upstream bodies of the wrong shape.
HTTP_FAILURES = (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError)
CLAUDE_FAILURES = (anthropic.APIError, ValueError, KeyError, IndexError, TypeError)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3001"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

nlp = spacy.load("de_core_news_md")
_nouns = Nouns()

DEEPL_API_KEY = os.getenv("DEEPL_API_KEY")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

# ── Paradigm helpers ──────────────────────────────────────────────────────────

DEFINITE_ARTICLES = {
    "m": {"Nominative": "der", "Accusative": "den", "Dative": "dem", "Genitive": "des"},
    "f": {"Nominative": "die", "Accusative": "die", "Dative": "der", "Genitive": "der"},
    "n": {"Nominative": "das", "Accusative": "das", "Dative": "dem", "Genitive": "des"},
}
PLURAL_ARTICLES = {
    "Nominative": "die", "Accusative": "die", "Dative": "den", "Genitive": "der",
}
_CASE_MAP = {
    "nominativ": "Nominative",
    "akkusativ": "Accusative",
    "dativ":     "Dative",
    "genitiv":   "Genitive",
}
_GENUS_LABELS = {"m": "Masculine", "f": "Feminine", "n": "Neuter", "pl": "Plural only"}

_IRREGULAR_PRES_PLURAL = {
    "sein": {"wir": "sind", "ihr": "seid", "sie/Sie": "sind"},
}


def _present_plural(infinitive: str) -> dict:
    if infinitive in _IRREGULAR_PRES_PLURAL:
        return _IRREGULAR_PRES_PLURAL[infinitive]
    if infinitive.endswith("en"):
        stem = infinitive[:-2]
    elif infinitive.endswith("n"):
        stem = infinitive[:-1]
    else:
        stem = infinitive
    ihr = stem + ("et" if stem.endswith(("t", "d")) else "t")
    return {"wir": infinitive, "ihr": ihr, "sie/Sie": infinitive}


def _past_forms(ich: str) -> dict:
    wir = ich + ("n" if ich.endswith("e") else "en")
    du  = ich + ("t" if ich[-1] in "sßzx" else "st")
    return {
        "du":        du,
        "er/sie/es": ich,
        "wir":       wir,
        "ihr":       ich + "t",
        "sie/Sie":   wir,
    }


# Wikimedia's robot policy (https://w.wiki/4wJS) rejects generic user agents with
# a 403, so this must identify the app and carry a contact address.
WIKIMEDIA_USER_AGENT = (
    "GrammarCruncher/1.0 "
    "(https://grammarcruncher.languages.ufl.edu; webmaster@ufl.edu) httpx"
)


async def fetch_verb_wiktionary(lemma: str) -> dict:
    url = (
        "https://de.wiktionary.org/w/api.php"
        f"?action=query&prop=revisions&rvprop=content&rvslots=main"
        f"&titles={urllib.parse.quote(lemma)}&format=json"
    )
    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": WIKIMEDIA_USER_AGENT}) as client:
            r = await client.get(url)
            r.raise_for_status()
            data = r.json()
        page = next(iter(data["query"]["pages"].values()), None)
        if page is None:
            return {"error": "wiktionary_unavailable"}
        wikitext = page["revisions"][0]["slots"]["main"]["*"]
    except HTTP_FAILURES:
        return {"error": "wiktionary_unavailable"}

    match = re.search(r"{{Deutsch Verb Übersicht(.*?)^}}", wikitext, re.DOTALL | re.MULTILINE)
    if not match:
        return {"error": "no_conjugation_template"}

    tmpl = match.group(1)

    def param(key):
        m = re.search(rf"\|\s*{re.escape(key)}\s*=\s*([^\|\n}}]+)", tmpl)
        return m.group(1).strip() if m else None

    ich_pres  = param("Präsens_ich")
    du_pres   = param("Präsens_du")
    er_pres   = param("Präsens_er, sie, es")
    ich_past  = param("Präteritum_ich")
    partizip  = param("Partizip II")
    hilfsverb = param("Hilfsverb")

    if not all([ich_pres, du_pres, er_pres, ich_past]):
        return {"error": "incomplete_template"}

    return {
        "type":        "verb",
        "lemma":       lemma,
        "partizip_ii": partizip,
        "hilfsverb":   hilfsverb,
        "present": {
            "ich":       ich_pres,
            "du":        du_pres,
            "er/sie/es": er_pres,
            **_present_plural(lemma),
        },
        "simple_past": {
            "ich": ich_past,
            **_past_forms(ich_past),
        },
    }


def fetch_noun_paradigm(lemma: str) -> dict:
    results = _nouns[lemma]
    if not results:
        return {"error": "not_found"}

    entry    = results[0]
    genus    = entry.get("genus", "f")
    flexion  = entry.get("flexion", {})
    articles = DEFINITE_ARTICLES.get(genus, DEFINITE_ARTICLES["f"])

    singular, plural = {}, {}
    for de_case, en_case in _CASE_MAP.items():
        sg = flexion.get(f"{de_case} singular", "")
        pl = flexion.get(f"{de_case} plural", "")
        singular[en_case] = f"{articles[en_case]} {sg}".strip() if sg else "—"
        plural[en_case]   = f"{PLURAL_ARTICLES[en_case]} {pl}".strip() if pl else "—"

    return {
        "type":     "noun",
        "lemma":    lemma,
        "gender":   _GENUS_LABELS.get(genus, genus),
        "singular": singular,
        "plural":   plural,
    }

POS_LABELS = {
    "NOUN":  "Noun",
    "VERB":  "Verb",
    "AUX":   "Auxiliary Verb",
    "ADJ":   "Adjective",
    "ADV":   "Adverb",
    "DET":   "Article",
    "ADP":   "Preposition",
    "PRON":  "Pronoun",
    "PROPN": "Proper Noun",
    "CCONJ": "Conjunction",
    "SCONJ": "Conjunction",
    "PART":  "Particle",
    "NUM":   "Numeral",
}

MORPH_VALUE_LABELS = {
    "Gender":   {"Masc": "Masculine", "Fem": "Feminine", "Neut": "Neuter"},
    "Case":     {"Nom": "Nominative", "Acc": "Accusative", "Dat": "Dative", "Gen": "Genitive"},
    "Number":   {"Sing": "Singular", "Plur": "Plural"},
    "Tense":    {"Pres": "Present", "Past": "Past"},
    "Person":   {"1": "1st", "2": "2nd", "3": "3rd"},
    "Mood":     {"Ind": "Indicative", "Sub": "Subjunctive", "Imp": "Imperative"},
    "VerbForm": {"Fin": "Finite", "Inf": "Infinitive", "Part": "Participle"},
    "Definite": {"Def": "Definite", "Ind": "Indefinite"},
}

RELEVANT_FEATURES = {
    "NOUN":  ["Gender", "Case", "Number"],
    "PROPN": ["Gender", "Case", "Number"],
    "VERB":  ["Tense", "Person", "Number", "Mood", "VerbForm"],
    "AUX":   ["Tense", "Person", "Number", "Mood", "VerbForm"],
    "DET":   ["Definite", "Gender", "Case", "Number"],
    "ADJ":   ["Gender", "Case", "Number"],
    "PRON":  ["Gender", "Case", "Number", "Person"],
}


def analyse_token(tok):
    pos = POS_LABELS.get(tok.pos_, tok.pos_.capitalize())
    relevant_keys = RELEVANT_FEATURES.get(tok.pos_, [])
    features = {}
    for key in relevant_keys:
        values = tok.morph.get(key)
        if values:
            raw = values[0]
            features[key] = MORPH_VALUE_LABELS.get(key, {}).get(raw, raw)
    return {
        "text":     tok.text,
        "lemma":    tok.lemma_,
        "pos":      pos,
        "features": features,
    }


async def fetch_examples_haiku(query: str) -> dict:
    if not ANTHROPIC_API_KEY:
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
        client = anthropic.AsyncAnthropic(api_key=ANTHROPIC_API_KEY)
        message = await client.messages.create(
            model="claude-haiku-4-5-20251001",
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
        text = block.text.strip()
        # Strip markdown code fences if the model wraps output
        if text.startswith("```"):
            text = text.split("```")[1]
            text = text.removeprefix("json")
            text = text.strip()
        examples = json.loads(text)
        if isinstance(examples, list):
            return {"examples": examples, "query": query}
    except CLAUDE_FAILURES:
        return {"examples": [], "query": query}

    return {"examples": [], "query": query}


@app.get("/paradigm")
async def paradigm(spelling: str = Query(..., min_length=1)):
    doc = nlp(spelling.strip())
    tokens = [t for t in doc if t.pos_ != "PUNCT" and t.text.strip()]
    if not tokens:
        raise HTTPException(status_code=422, detail="No analysable tokens found.")

    tok   = tokens[0]
    pos   = tok.pos_
    lemma = tok.lemma_

    if pos in ("VERB", "AUX"):
        return await fetch_verb_wiktionary(lemma)
    elif pos == "NOUN":
        return fetch_noun_paradigm(lemma)
    else:
        return {"type": "unsupported", "lemma": lemma, "pos": POS_LABELS.get(pos, pos)}


@app.get("/word-info")
def word_info(spelling: str = Query(..., min_length=1)):
    doc = nlp(spelling)
    tokens = [analyse_token(t) for t in doc if t.pos_ != "PUNCT" and t.text.strip()]
    if not tokens:
        raise HTTPException(status_code=422, detail="No analysable tokens found.")
    return {"spelling": spelling, "tokens": tokens}


@app.get("/examples")
async def examples(text: str = Query(..., min_length=1)):
    return await fetch_examples_haiku(text)


@app.get("/translate")
async def translate(text: str = Query(..., min_length=1)):
    if not DEEPL_API_KEY:
        return {"translation": None, "error": "no_key"}
    base = "https://api-free.deepl.com" if DEEPL_API_KEY.endswith(":fx") else "https://api.deepl.com"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.post(
                f"{base}/v2/translate",
                headers={"Authorization": f"DeepL-Auth-Key {DEEPL_API_KEY}"},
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
