"""The FastAPI app. `create_app` builds it; the lifespan loads and closes everything heavy."""

import contextlib
import logging
import os

import anthropic
import german_nouns.lookup
import httpx
import spacy
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from rules import upstreams, wiktionary
from rules.grammar import POS_LABELS, analyse_token, noun_paradigm
from rules.ratelimit import FixedWindowLimiter
from rules.settings import Settings, SettingsError

log = logging.getLogger(__name__)

# These log each outbound request's full URL at INFO, and that URL carries the student's text (the
# Wiktionary lemma). Failures are logged by `upstreams.log_upstream_failure` instead (R7).
# `httpx2` is not a typo: anthropic 1.3.0 sends through httpx2, which has its own loggers and
# logs every request at INFO the same way.
QUIET_LOGGERS = ("httpx", "httpcore", "httpx2")


def create_app(
    settings: Settings | None = None, *, nlp=None, nouns=None, http=None, claude=None, limiter=None
) -> FastAPI:
    """Build the app. Injected objects are used as they are and never closed here; anything not
    injected is created in the lifespan and closed at shutdown (R12). Without `settings`, they come
    from the process environment, and an unsafe setup raises SettingsError (R14)."""
    if settings is None:
        try:
            settings = Settings.from_env(os.environ)
        except SettingsError as exc:
            log.error("refusing to start: %s", exc)
            raise

    if limiter is None:
        limiter = FixedWindowLimiter(settings.rate_limit_per_min)
    verb_cache = wiktionary.WiktionaryCache()

    for name in QUIET_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI):
        # uvicorn's access log writes every query string. dev.sh passes --no-access-log; this keeps
        # an image CMD that forgets the flag from logging student text (R7).
        logging.getLogger("uvicorn.access").disabled = True
        owned_http = owned_claude = None
        app.state.nlp = nlp if nlp is not None else spacy.load("de_core_news_md")
        app.state.nouns = nouns if nouns is not None else german_nouns.lookup.Nouns()
        if http is None:
            owned_http = httpx.AsyncClient(timeout=8.0)
        app.state.http = http if http is not None else owned_http
        if claude is None and settings.anthropic_api_key:
            owned_claude = anthropic.AsyncAnthropic(
                api_key=settings.anthropic_api_key, timeout=8.0, max_retries=0
            )
        app.state.claude = claude if claude is not None else owned_claude
        app.state.ready = True
        try:
            yield
        finally:
            app.state.ready = False
            if owned_http is not None:
                await owned_http.aclose()
            if owned_claude is not None:
                await owned_claude.close()

    app = FastAPI(
        title="GC Rule Engine",
        lifespan=lifespan,
        docs_url=None if settings.production else "/docs",
        redoc_url=None if settings.production else "/redoc",
        openapi_url=None if settings.production else "/openapi.json",
    )
    app.state.ready = False

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET"],
        allow_headers=["*"],
    )

    def paid_gate(request: Request) -> Response | None:
        """R8: in production, count this call against its identity, or say why it can't go on.

        Called from inside the paid handlers, so it runs after query validation (a 422 never
        counts) and before any upstream call. It reads the identity from a header the proxy sets
        (`settings.identity_header`); nothing here can tell a spoofed one, which is why the service
        must be reachable only through that proxy. The identity is never logged.
        """
        if not settings.production:
            return None
        identity = request.headers.get(settings.identity_header, "").strip()
        if not identity:
            return Response(status_code=401)
        if not limiter.allow(identity):
            return JSONResponse(status_code=429, content={"error": "rate_limited"})
        return None

    @app.get("/healthz")
    async def healthz():
        ok = bool(app.state.ready)
        return JSONResponse({"ok": ok}, status_code=200 if ok else 503)

    @app.get("/paradigm")
    async def paradigm(spelling: str = Query(..., min_length=1, max_length=settings.max_spelling_len)):
        doc = app.state.nlp(spelling.strip())
        tokens = [t for t in doc if t.pos_ != "PUNCT" and t.text.strip()]
        if not tokens:
            raise HTTPException(status_code=422, detail="No analysable tokens found.")

        tok   = tokens[0]
        pos   = tok.pos_
        lemma = tok.lemma_

        if pos in ("VERB", "AUX"):
            return await wiktionary.fetch_verb(
                lemma, http=app.state.http, contact=settings.wikimedia_contact, cache=verb_cache
            )
        elif pos == "NOUN":
            return noun_paradigm(lemma, nouns=app.state.nouns)
        else:
            return {"type": "unsupported", "lemma": lemma, "pos": POS_LABELS.get(pos, pos)}

    @app.get("/word-info")
    def word_info(spelling: str = Query(..., min_length=1, max_length=settings.max_spelling_len)):
        doc = app.state.nlp(spelling)
        tokens = [analyse_token(t) for t in doc if t.pos_ != "PUNCT" and t.text.strip()]
        if not tokens:
            raise HTTPException(status_code=422, detail="No analysable tokens found.")
        return {"spelling": spelling, "tokens": tokens}

    @app.get("/examples")
    async def examples(request: Request, text: str = Query(..., min_length=1, max_length=settings.max_text_len)):
        if (refused := paid_gate(request)) is not None:
            return refused
        return await upstreams.examples(text, claude=app.state.claude, model=settings.anthropic_model)

    @app.get("/translate")
    async def translate(request: Request, text: str = Query(..., min_length=1, max_length=settings.max_text_len)):
        if (refused := paid_gate(request)) is not None:
            return refused
        return await upstreams.translate(text, http=app.state.http, api_key=settings.deepl_api_key)

    return app
