"""Pure grammar helpers: no spaCy import, no network (R12)."""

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


def noun_paradigm(lemma: str, *, nouns) -> dict:
    results = nouns[lemma]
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
