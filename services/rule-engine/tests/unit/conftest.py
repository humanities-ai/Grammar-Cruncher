"""Seams for importing the Rule Engine without the spaCy model or the network (plan.md, T1.2).

Every unit test gets these patches automatically (the fakes live in fakes.py):
  - `spacy.load` returns a `FakeNLP`; any name but `de_core_news_md` raises;
  - `german_nouns.lookup.Nouns` builds a `FakeNouns` table;
  - `httpx.AsyncClient` is a subclass whose transport is an `httpx.MockTransport` that records
    every request and answers with `fake_http.handler`;
  - `anthropic.AsyncAnthropic` is a fake whose async `messages.create` records its arguments and
    answers with `fake_claude.respond`.

`main.py` calls all four through their module attributes, so the patches hold as long as `main`
is imported after them. `load_main` makes sure of that: it drops any cached `main`/`rules*`
first. Set keys with `monkeypatch.setenv` before calling it, because today's `main.py` reads them
at import. Importing `main` this way imports the spaCy package but never loads the model.
"""

import contextlib
import sys

import anthropic
import german_nouns.lookup
import httpx
import pytest
import spacy
from fakes import (
    DEFAULT_NOUNS,
    FakeClaude,
    FakeHTTP,
    FakeNLP,
    FakeNouns,
    FakeSpacy,
    make_anthropic_class,
    make_async_client_class,
)
from fastapi.testclient import TestClient


@pytest.fixture
def fake_spacy() -> FakeSpacy:
    return FakeSpacy()


@pytest.fixture
def fake_nlp(fake_spacy) -> FakeNLP:
    return fake_spacy.nlp


@pytest.fixture
def fake_nouns() -> FakeNouns:
    return FakeNouns({k: list(v) for k, v in DEFAULT_NOUNS.items()})


@pytest.fixture
def fake_http() -> FakeHTTP:
    return FakeHTTP()


@pytest.fixture
def fake_claude() -> FakeClaude:
    return FakeClaude()


@pytest.fixture(autouse=True)
def _upstream_seams(monkeypatch, fake_spacy, fake_nouns, fake_http, fake_claude):
    monkeypatch.setattr(spacy, "load", fake_spacy.load)
    monkeypatch.setattr(german_nouns.lookup, "Nouns", lambda *a, **k: fake_nouns)
    monkeypatch.setattr(httpx, "AsyncClient", make_async_client_class(fake_http))
    monkeypatch.setattr(anthropic, "AsyncAnthropic", make_anthropic_class(fake_claude))


def _drop_rule_engine_modules() -> None:
    for name in list(sys.modules):
        if name in ("main", "rules") or name.startswith("rules."):
            del sys.modules[name]


@pytest.fixture
def load_main(_upstream_seams):
    """`load_main()` imports a fresh `main` under the seams. Call it after setting env vars."""
    _drop_rule_engine_modules()

    def _load():
        _drop_rule_engine_modules()
        import main

        return main

    yield _load
    _drop_rule_engine_modules()


@pytest.fixture
def rule_engine(load_main):
    """`with rule_engine() as client:` is a TestClient over a freshly imported `main.app`.

    `raise_server_exceptions=False`, so an unhandled exception is the 500 a real client sees.
    """

    @contextlib.contextmanager
    def _client():
        main = load_main()
        with TestClient(main.app, raise_server_exceptions=False) as client:
            yield client

    return _client
