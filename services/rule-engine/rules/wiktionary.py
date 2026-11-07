"""Verb conjugation from the de.wiktionary conjugation template."""

import re
import urllib.parse
from collections import OrderedDict

from rules.grammar import _past_forms, _present_plural
from rules.upstreams import HTTP_FAILURES, UpstreamShapeError, log_upstream_failure


def user_agent(contact: str) -> str:
    """Wikimedia's robot policy (https://w.wiki/4wJS) rejects generic user agents with a 403, so
    this identifies the app and carries a contact address (`WIKIMEDIA_CONTACT`)."""
    return f"GrammarCruncher/1.0 (https://grammarcruncher.languages.ufl.edu; {contact}) httpx"


class WiktionaryCache:
    """A bounded least-recently-used cache of parsed results by lemma (R9).

    In-process, like the rate limiter (one uvicorn worker). Only `fetch_verb` writes to it, and
    only results of a page that was fetched; a failed fetch is never stored.
    """

    def __init__(self, maxsize: int = 4096):
        self._maxsize = maxsize
        self._entries: OrderedDict[str, dict] = OrderedDict()

    def get(self, lemma: str) -> dict | None:
        entry = self._entries.get(lemma)
        if entry is not None:
            self._entries.move_to_end(lemma)
        return entry

    def put(self, lemma: str, result: dict) -> None:
        self._entries[lemma] = result
        self._entries.move_to_end(lemma)
        while len(self._entries) > self._maxsize:
            self._entries.popitem(last=False)


async def fetch_verb(lemma: str, *, http, contact: str, cache: WiktionaryCache) -> dict:
    cached = cache.get(lemma)
    if cached is not None:
        return cached
    url = (
        "https://de.wiktionary.org/w/api.php"
        f"?action=query&prop=revisions&rvprop=content&rvslots=main"
        f"&titles={urllib.parse.quote(lemma)}&format=json"
    )
    try:
        r = await http.get(url, headers={"User-Agent": user_agent(contact)})
        r.raise_for_status()
        data = r.json()
        pages = data["query"]["pages"]
        if not isinstance(pages, dict):
            raise UpstreamShapeError("pages is not an object")
        page = next(iter(pages.values()), None)
        if page is None:
            raise UpstreamShapeError("no page in the answer")
        if not isinstance(page, dict):
            raise UpstreamShapeError("page is not an object")
        # MediaWiki answers a title with no page 200 and `{"-1": {"missing": ""}}`. That is a
        # fetched answer, not an outage, so it is cached like `no_conjugation_template`.
        wikitext = None
        if "missing" not in page:
            wikitext = page["revisions"][0]["slots"]["main"]["*"]
            if not isinstance(wikitext, str):
                raise UpstreamShapeError("wikitext is not a string")
    except HTTP_FAILURES as exc:
        log_upstream_failure("paradigm", "wiktionary", exc)
        return {"error": "wiktionary_unavailable"}

    result = {"error": "not_found"} if wikitext is None else parse_conjugation(wikitext, lemma)
    cache.put(lemma, result)
    return result


def parse_conjugation(wikitext: str, lemma: str) -> dict:
    """The verb shape from a page's conjugation template, or a fixed error code. Pure."""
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
