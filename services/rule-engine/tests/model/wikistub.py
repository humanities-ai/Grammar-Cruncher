"""A synthetic de.wiktionary for the model suite. Nothing here reaches the network.

`WikiStub.client()` is an `httpx.AsyncClient` over an `httpx.MockTransport`. It records every
request and answers the MediaWiki query API: a conjugation page for `spielen`, and a "missing"
page (no revisions, which is what the real API returns for an unknown title) for anything else.
All page text is synthetic.
"""

import httpx

WIKTIONARY_HOST = "de.wiktionary.org"
STUB_LEMMA = "spielen"

SPIELEN_WIKITEXT = """== spielen ({{Sprache|Deutsch}}) ==
=== {{Wortart|Verb|Deutsch}} ===
{{Deutsch Verb Übersicht
|Präsens_ich=spiele
|Präsens_du=spielst
|Präsens_er, sie, es=spielt
|Präteritum_ich=spielte
|Partizip II=gespielt
|Konjunktiv II_ich=spielte
|Imperativ Singular=spiel
|Hilfsverb=haben
}}
"""


def _page_answer(title: str) -> dict:
    if title == STUB_LEMMA:
        page = {
            "pageid": 4242,
            "ns": 0,
            "title": title,
            "revisions": [{"slots": {"main": {"*": SPIELEN_WIKITEXT}}}],
        }
        return {"batchcomplete": "", "query": {"pages": {"4242": page}}}
    return {
        "batchcomplete": "",
        "query": {"pages": {"-1": {"ns": 0, "title": title, "missing": ""}}},
    }


class WikiStub:
    def __init__(self):
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.host != WIKTIONARY_HOST:
            return httpx.Response(404, text="the model suite stubs only de.wiktionary")
        return httpx.Response(
            200, json=_page_answer(request.url.params.get("titles", ""))
        )

    def titles(self) -> list[str]:
        return [r.url.params.get("titles", "") for r in self.requests]

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handler))
