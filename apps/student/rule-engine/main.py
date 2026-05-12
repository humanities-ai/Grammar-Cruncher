import os
import json
import anthropic
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import httpx
import spacy

app = FastAPI(title="GC Rule Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

nlp = spacy.load("de_core_news_md")

DEEPL_API_KEY = os.getenv("DEEPL_API_KEY")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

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
        text = message.content[0].text.strip()
        # Strip markdown code fences if the model wraps output
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
            text = text.strip()
        examples = json.loads(text)
        if isinstance(examples, list):
            return {"examples": examples, "query": query}
    except Exception:
        pass

    return {"examples": [], "query": query}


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
            result = r.json()
            return {"translation": result["translations"][0]["text"], "error": None}
    except Exception as e:
        return {"translation": None, "error": str(e)}
