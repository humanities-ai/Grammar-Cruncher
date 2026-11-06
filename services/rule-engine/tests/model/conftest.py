"""One started Rule Engine for the whole model suite (R16).

The real `de_core_news_md` model and the real `german_nouns` table load once, in the app's own
lifespan, the first time a model test asks for `client`. Only Wiktionary is stubbed (wikistub.py).
tests/conftest.py's socket guard is on for every test, so every request a test sends through
`client` runs under it, and its teardown fails the test if anything tried a real connection.

These fixtures are reached only by `model`-marked tests, which tests/conftest.py skips unless the
`-m` expression names `model`, so the unit run never loads the model.
"""

import asyncio

import pytest
from fastapi.testclient import TestClient
from wikistub import WikiStub

from rules.app import create_app
from rules.settings import Settings

# The dev defaults, spelled out: no keys, the 100-character spelling limit (R5).
DEV_ENV = {"RULES_ENV": "development"}


@pytest.fixture(scope="session")
def dev_settings() -> Settings:
    return Settings.from_env(DEV_ENV)


@pytest.fixture(scope="session")
def wiki() -> WikiStub:
    return WikiStub()


@pytest.fixture(scope="session")
def client(dev_settings, wiki):
    http = wiki.client()
    app = create_app(dev_settings, http=http)
    with TestClient(app) as started:
        yield started
    asyncio.run(http.aclose())
