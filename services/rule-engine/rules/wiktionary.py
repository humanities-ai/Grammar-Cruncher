"""Verb conjugation from the de.wiktionary conjugation template."""

import re
import urllib.parse

from rules.grammar import _past_forms, _present_plural
from rules.upstreams import HTTP_FAILURES, UpstreamShapeError, log_upstream_failure

# Wikimedia's robot policy (https://w.wiki/4wJS) rejects generic user agents with
# a 403, so this must identify the app and carry a contact address.
WIKIMEDIA_USER_AGENT = (
    "GrammarCruncher/1.0 "
    "(https://grammarcruncher.languages.ufl.edu; webmaster@ufl.edu) httpx"
)


async def fetch_verb(lemma: str, *, http) -> dict:
    url = (
        "https://de.wiktionary.org/w/api.php"
        f"?action=query&prop=revisions&rvprop=content&rvslots=main"
        f"&titles={urllib.parse.quote(lemma)}&format=json"
    )
    try:
        r = await http.get(url, headers={"User-Agent": WIKIMEDIA_USER_AGENT})
        r.raise_for_status()
        data = r.json()
        page = next(iter(data["query"]["pages"].values()), None)
        if page is None:
            raise UpstreamShapeError("no page in the answer")
        wikitext = page["revisions"][0]["slots"]["main"]["*"]
    except HTTP_FAILURES as exc:
        log_upstream_failure("paradigm", "wiktionary", exc)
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
