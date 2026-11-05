"""`create_app` and its settings: refusal, CORS, docs, `/healthz`, the model id (plan.md T3.1).

- R14: `create_app()` builds `Settings.from_env(os.environ)`; an unsafe production setup raises
  `SettingsError` and logs a record naming `CORS_ORIGINS`. `import main` (what uvicorn does) fails
  the same way.
- R13: `Settings`, not `os.getenv`, is the source of the keys and the model id (R10).
- R3: CORS allows only the configured origins, and only GET.
- R4: `/docs`, `/redoc` and `/openapi.json` are 404 in production and served in dev.
- R2: `/healthz` is 503 `{ok: false}` until the lifespan has loaded everything, 200 `{ok: true}`
  while ready, and makes no outbound call.

Two kinds of test. Those that pass `Settings.from_env({...})` import `rules.settings` in the test
body, so they fail on `ModuleNotFoundError: No module named 'rules.settings'` until T3.2. Those that
set `os.environ` and call `create_app()` run against today's code and fail on their assertions.
Upstreams are T1.2's seams (tests/unit/conftest.py); every key and origin is synthetic.
"""

import importlib
import json
import logging

import anthropic
import httpx
import pytest
from fakes import claude_message, text_block
from fastapi.testclient import TestClient

DEV_ORIGINS = ("http://localhost:3000", "http://localhost:3001")
OTHER_ORIGIN = "http://elsewhere.test"
DEEPL_KEY = "synthetic-deepl-key:fx"
CLAUDE_KEY = "synthetic-anthropic-key"
DEFAULT_MODEL = "claude-haiku-4-5-20251001"
OTHER_MODEL = "claude-synthetic-model-for-tests"
PRODUCTION = {"RULES_ENV": "production", "CORS_ORIGINS": ""}
DOCS = ["/docs", "/redoc", "/openapi.json"]


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


def create_app():
    return importlib.import_module("rules.app").create_app


def from_env(env):
    return importlib.import_module("rules.settings").Settings.from_env(env)


@pytest.fixture
def build(fake_nlp, fake_nouns):
    """`build(env, **injected)`: `create_app(Settings.from_env(env), nlp=…, nouns=…, http=…)`.

    The injected http client is the seam's recording client, so `fake_http.requests` shows every
    outbound call (the default handler fails the test). Pass `claude=` to inject one too.
    """

    def _build(env, **injected):
        kwargs = {
            "nlp": fake_nlp,
            "nouns": fake_nouns,
            "http": httpx.AsyncClient(timeout=8.0),
        }
        kwargs.update(injected)
        return create_app()(from_env(env), **kwargs)

    return _build


def three_pairs():
    return [{"de": f"Das Kind spielt {i}.", "en": f"Synthetic {i}."} for i in range(3)]


def preflight(client, origin, method="GET"):
    return client.options(
        "/word-info",
        headers={"Origin": origin, "Access-Control-Request-Method": method},
    )


def allowed_methods(resp):
    raw = resp.headers.get("access-control-allow-methods", "")
    return {m.strip() for m in raw.split(",") if m.strip()}


def assert_cors_allows(client, origin):
    pre = preflight(client, origin)
    assert pre.status_code == 200, pre.text
    assert pre.headers.get("access-control-allow-origin") == origin
    resp = client.get(
        "/word-info", params={"spelling": "Kind"}, headers={"Origin": origin}
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == origin


def assert_cors_refuses(client, origin):
    pre = preflight(client, origin)
    assert pre.status_code >= 400, f"preflight from {origin} allowed: {pre.status_code}"
    assert "access-control-allow-origin" not in pre.headers
    resp = client.get(
        "/word-info", params={"spelling": "Kind"}, headers={"Origin": origin}
    )
    assert "access-control-allow-origin" not in resp.headers


# ── R14: create_app and `import main` refuse an unsafe production setup ──────


@pytest.mark.parametrize("cors", ["http://a.test", None], ids=["non-empty", "unset"])
def test_create_app_refuses_unsafe_production_and_logs_why(monkeypatch, caplog, cors):
    monkeypatch.setenv("RULES_ENV", "production")
    if cors is not None:
        monkeypatch.setenv("CORS_ORIGINS", cors)
    factory = create_app()
    with caplog.at_level(logging.DEBUG), pytest.raises(ValueError) as raised:
        factory()
    assert type(raised.value).__name__ == "SettingsError"
    assert type(raised.value).__module__ == "rules.settings"
    assert any(
        r.levelno >= logging.WARNING and "CORS_ORIGINS" in r.getMessage()
        for r in caplog.records
    ), (
        f"no WARNING+ record naming CORS_ORIGINS: {[r.getMessage() for r in caplog.records]}"
    )


def test_importing_main_refuses_unsafe_production(monkeypatch, load_main):
    """What uvicorn does with `main:app`: the import itself fails, so the process exits."""
    monkeypatch.setenv("RULES_ENV", "production")
    monkeypatch.setenv("CORS_ORIGINS", "http://a.test")
    with pytest.raises(ValueError) as raised:
        load_main()
    assert type(raised.value).__name__ == "SettingsError"


def test_create_app_refuses_unknown_rules_env(monkeypatch):
    monkeypatch.setenv("RULES_ENV", "staging")
    factory = create_app()
    with pytest.raises(ValueError) as raised:
        factory()
    assert type(raised.value).__name__ == "SettingsError"


# ── R13, R10: Settings is the source, not os.getenv ──────────────────────────


def test_deepl_key_comes_from_settings_not_the_environment(
    monkeypatch, build, fake_http
):
    monkeypatch.setenv("DEEPL_API_KEY", "synthetic-env-only-key:fx")
    with TestClient(build({})) as client:
        body = client.get("/translate", params={"text": "Das Kind"}).json()
    assert body == {"translation": None, "error": "no_key"}
    assert fake_http.requests == []


def test_deepl_key_in_settings_is_used(build, fake_http):
    fake_http.respond(json={"translations": [{"text": "The child"}]})
    with TestClient(build({"DEEPL_API_KEY": DEEPL_KEY})) as client:
        body = client.get("/translate", params={"text": "Das Kind"}).json()
    assert body == {"translation": "The child", "error": None}
    [request] = fake_http.requests
    assert request.headers["authorization"] == f"DeepL-Auth-Key {DEEPL_KEY}"


def test_anthropic_key_comes_from_settings_not_the_environment(
    monkeypatch, build, fake_claude
):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "synthetic-env-only-key")
    with TestClient(build({})) as client:
        body = client.get("/examples", params={"text": "Das Kind spielt"}).json()
    assert body == {"examples": [], "query": "Das Kind spielt", "error": "no_key"}
    assert fake_claude.clients == []


def test_anthropic_key_in_settings_builds_the_client(build, fake_claude):
    fake_claude.reply(claude_message(text_block_json()))
    with TestClient(build({"ANTHROPIC_API_KEY": CLAUDE_KEY})) as client:
        assert (
            client.get("/examples", params={"text": "Das Kind spielt"}).status_code
            == 200
        )
    assert [c.get("api_key") for c in fake_claude.clients] == [CLAUDE_KEY]


def text_block_json():
    return text_block(json.dumps(three_pairs()))


@pytest.mark.parametrize(
    ("env", "model"),
    [({}, DEFAULT_MODEL), ({"ANTHROPIC_MODEL": OTHER_MODEL}, OTHER_MODEL)],
    ids=["default", "override"],
)
def test_examples_uses_the_settings_model(monkeypatch, build, fake_claude, env, model):
    monkeypatch.setenv(
        "ANTHROPIC_MODEL", "claude-env-only-model"
    )  # must not win over settings
    fake_claude.reply(claude_message(text_block_json()))
    claude = anthropic.AsyncAnthropic(api_key=CLAUDE_KEY)  # the seam's fake
    with TestClient(build(env, claude=claude)) as client:
        assert (
            client.get("/examples", params={"text": "Das Kind spielt"}).status_code
            == 200
        )
    assert [c["model"] for c in fake_claude.calls] == [model]


def test_create_app_without_settings_reads_anthropic_model_from_the_environment(
    monkeypatch, fake_claude
):
    """create_app() is `create_app(Settings.from_env(os.environ))`, not the module constant."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    monkeypatch.setenv("ANTHROPIC_MODEL", OTHER_MODEL)
    fake_claude.reply(claude_message(text_block_json()))
    with TestClient(create_app()()) as client:
        assert (
            client.get("/examples", params={"text": "Das Kind spielt"}).status_code
            == 200
        )
    assert [c["model"] for c in fake_claude.calls] == [OTHER_MODEL]


# ── R3: CORS ─────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("origin", DEV_ORIGINS)
def test_cors_dev_default_allows_the_two_apps(origin):
    with TestClient(create_app()()) as client:
        assert_cors_allows(client, origin)


def test_cors_dev_default_refuses_another_origin():
    with TestClient(create_app()()) as client:
        assert_cors_refuses(client, OTHER_ORIGIN)


@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE"])
def test_cors_allows_get_only_by_default(method):
    with TestClient(create_app()()) as client:
        assert allowed_methods(preflight(client, DEV_ORIGINS[0])) == {"GET"}
        pre = preflight(client, DEV_ORIGINS[0], method)
    assert pre.status_code == 400, f"preflight for {method} allowed"
    assert method not in allowed_methods(pre)


def test_cors_uses_only_the_configured_origins(build):
    with TestClient(build({"CORS_ORIGINS": "http://a.test, http://b.test"})) as client:
        assert_cors_allows(client, "http://a.test")
        assert_cors_allows(client, "http://b.test")
        for origin in (*DEV_ORIGINS, OTHER_ORIGIN):
            assert_cors_refuses(client, origin)
        assert allowed_methods(preflight(client, "http://a.test")) == {"GET"}
        assert preflight(client, "http://a.test", "POST").status_code == 400


def test_cors_explicit_empty_allows_no_origin(build):
    with TestClient(build({"CORS_ORIGINS": ""})) as client:
        for origin in (*DEV_ORIGINS, OTHER_ORIGIN):
            assert_cors_refuses(client, origin)


def test_cors_production_allows_no_origin(build):
    with TestClient(build(PRODUCTION)) as client:
        for origin in DEV_ORIGINS:
            assert_cors_refuses(client, origin)


# ── R4: docs off in production ───────────────────────────────────────────────


@pytest.mark.parametrize("path", DOCS)
def test_docs_are_404_in_production(build, path):
    with TestClient(build(PRODUCTION)) as client:
        assert client.get(path).status_code == 404


@pytest.mark.parametrize("path", DOCS)
def test_docs_are_404_when_production_comes_from_the_environment(monkeypatch, path):
    for name, value in PRODUCTION.items():
        monkeypatch.setenv(name, value)
    with TestClient(create_app()()) as client:
        assert client.get(path).status_code == 404


@pytest.mark.parametrize("path", DOCS)
def test_docs_are_served_in_dev(build, path):
    with TestClient(build({})) as client:
        assert client.get(path).status_code == 200


# ── R2: /healthz ─────────────────────────────────────────────────────────────


def test_healthz_is_503_before_startup():
    """No lifespan has run (TestClient outside `with`), so nothing has loaded."""
    resp = TestClient(create_app()()).get("/healthz")
    assert resp.status_code == 503
    assert resp.json() == {"ok": False}


def test_healthz_is_503_before_startup_with_settings(build):
    resp = TestClient(build({})).get("/healthz")
    assert resp.status_code == 503
    assert resp.json() == {"ok": False}


@pytest.mark.parametrize("env", [{}, PRODUCTION], ids=["dev", "production"])
def test_healthz_is_200_once_started_and_calls_nothing(
    build, env, fake_http, fake_nlp, fake_claude
):
    claude = anthropic.AsyncAnthropic(api_key=CLAUDE_KEY)
    with TestClient(build(env, claude=claude)) as client:
        resp = client.get("/healthz")  # no identity header, even in production
    assert resp.status_code == 200
    assert resp.json() == {"ok": True}
    assert fake_http.requests == []
    assert fake_claude.calls == []
    assert fake_nlp.calls == []


def test_healthz_reports_ready_only_after_the_lifespan_loads(
    monkeypatch, fake_spacy, fake_http, fake_claude
):
    """Through the real lifespan (nothing injected): ready is still False while spaCy loads."""
    import spacy

    monkeypatch.setenv("DEEPL_API_KEY", DEEPL_KEY)
    monkeypatch.setenv("ANTHROPIC_API_KEY", CLAUDE_KEY)
    holder = {}
    seen = []

    def load(name, *args, **kwargs):
        seen.append(getattr(holder["app"].state, "ready", None))
        return fake_spacy.load(name, *args, **kwargs)

    monkeypatch.setattr(spacy, "load", load)
    holder["app"] = app = create_app()()
    client = TestClient(app)
    assert client.get("/healthz").status_code == 503
    with client:
        resp = client.get("/healthz")
        assert resp.status_code == 200
        assert resp.json() == {"ok": True}
    assert seen == [False], "ready was set before spaCy finished loading"
    assert fake_spacy.loads == ["de_core_news_md"]
    assert fake_http.requests == []
    assert fake_claude.calls == []

    after = client.get("/healthz")  # shut down: draining/stopped is not ready
    assert after.status_code == 503
    assert after.json() == {"ok": False}
