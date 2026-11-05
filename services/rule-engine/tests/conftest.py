"""Test harness for the Rule Engine.

Four guarantees, all automatic:
  - tests marked `model` (they load the real spaCy model, about 650 MB) run only when the `-m`
    expression asks for them. agent-verify passes `-m "not e2e"`, which would otherwise select them.
  - no Rule Engine environment variable leaks into a test from the shell or a `.env`;
  - `dotenv.load_dotenv` does nothing, so no test reads a `.env`;
  - any AF_INET or AF_INET6 connect fails the test, so no test reaches DeepL, Anthropic or Wiktionary.
"""

import re
import socket

import dotenv
import pytest

# Every variable the Rule Engine reads (design.md, "Settings"). Cleared before each test; a test
# sets what it needs with monkeypatch.setenv.
RULE_ENGINE_ENV_VARS = (
    "RULES_ENV",
    "CORS_ORIGINS",
    "ANTHROPIC_MODEL",
    "DEEPL_API_KEY",
    "ANTHROPIC_API_KEY",
    "MAX_SPELLING_LEN",
    "MAX_TEXT_LEN",
    "RATE_LIMIT_PER_MIN",
    "IDENTITY_HEADER",
    "WIKIMEDIA_CONTACT",
)


def names_model(markexpr: str) -> bool:
    """True when the -m expression asks for model tests (`model`, not `not model`)."""
    tokens = re.findall(r"\w+|\S", markexpr or "")
    return any(
        t == "model" and (i == 0 or tokens[i - 1] != "not")
        for i, t in enumerate(tokens)
    )


def pytest_collection_modifyitems(config, items):
    if names_model(config.getoption("markexpr", default="")):
        return
    skip = pytest.mark.skip(reason="loads the spaCy model; run with: pytest -m model")
    for item in items:
        if "model" in item.keywords:
            item.add_marker(skip)


@pytest.fixture(autouse=True)
def _isolated_env(monkeypatch):
    for name in RULE_ENGINE_ENV_VARS:
        monkeypatch.delenv(name, raising=False)

    def load_dotenv_stub(*args, **kwargs):
        return False

    # main.py does `from dotenv import load_dotenv` at import time, which runs inside a test,
    # after this patch, so it binds the stub.
    monkeypatch.setattr(dotenv, "load_dotenv", load_dotenv_stub)


class NetworkBlockedError(OSError):
    """Raised by the socket guard. An OSError so code under test sees a plausible failure."""


@pytest.fixture(autouse=True)
def network_guard(monkeypatch):
    """Fail any inet connect. Returns the list of blocked attempts (also asserted empty at teardown).

    The teardown check matters: code that catches OSError (httpx turns it into ConnectError)
    would otherwise hide an attempted real call behind a degraded response.
    """
    blocked: list[tuple] = []

    def guarded(original):
        def wrapper(self, address, *args, **kwargs):
            if self.family in (socket.AF_INET, socket.AF_INET6):
                blocked.append(address)
                raise NetworkBlockedError(
                    f"network access is blocked in tests: {address!r}"
                )
            return original(self, address, *args, **kwargs)

        return wrapper

    monkeypatch.setattr(socket.socket, "connect", guarded(socket.socket.connect))
    monkeypatch.setattr(socket.socket, "connect_ex", guarded(socket.socket.connect_ex))
    yield blocked
    assert not blocked, f"a test tried to open network connections: {blocked}"
