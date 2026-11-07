"""The harness itself: socket guard, env isolation, dotenv stub, and the model-skip hook."""

import os
import socket
import subprocess
import sys
import textwrap
from pathlib import Path

import dotenv
import pytest

CONFTEST = Path(__file__).resolve().parents[1] / "conftest.py"

RULE_ENGINE_VARS = (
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


@pytest.mark.parametrize(
    ("family", "address"),
    [
        (socket.AF_INET, ("127.0.0.1", 9)),
        (socket.AF_INET6, ("::1", 9, 0, 0)),
    ],
)
def test_socket_guard_blocks_inet_connects(network_guard, family, address):
    with (
        socket.socket(family, socket.SOCK_STREAM) as s,
        pytest.raises(OSError, match="blocked"),
    ):
        s.connect(address)
    assert network_guard == [address]
    network_guard.clear()  # the guard's teardown fails the test while this is non-empty


def test_socket_guard_blocks_connect_ex(network_guard):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s, pytest.raises(OSError):
        s.connect_ex(("127.0.0.1", 9))
    network_guard.clear()


def test_socket_guard_allows_local_pairs(network_guard):
    a, b = socket.socketpair()
    with a, b:
        a.sendall(b"ok")
        assert b.recv(2) == b"ok"
    assert network_guard == []


def test_rule_engine_variables_are_cleared():
    for name in RULE_ENGINE_VARS:
        assert name not in os.environ


def test_env_set_by_a_test_does_not_outlive_it_first_half(monkeypatch):
    monkeypatch.setenv("RULES_ENV", "production")
    assert os.environ["RULES_ENV"] == "production"


def test_env_set_by_a_test_does_not_outlive_it_second_half():
    assert "RULES_ENV" not in os.environ


def test_load_dotenv_is_a_stub(tmp_path, monkeypatch):
    synthetic = tmp_path / "synthetic.env"
    synthetic.write_text("DEEPL_API_KEY=not-a-real-key\n")
    assert dotenv.load_dotenv(dotenv_path=synthetic, override=True) is False
    assert "DEEPL_API_KEY" not in os.environ

    # A name imported inside a test (as main.py does) binds the stub too.
    from dotenv import load_dotenv

    assert load_dotenv(dotenv_path=synthetic, override=True) is False
    assert "DEEPL_API_KEY" not in os.environ


@pytest.mark.model
def test_model_marker_runs_only_when_asked():
    """Skipped by default and by `-m "not model"`; runs (and passes) under `-m model`."""
    assert True


def _run_pytest_in_scratch(tmp_path, *args):
    """Run a one-test suite that uses the real conftest, in a scratch rootdir."""
    (tmp_path / "conftest.py").write_text(CONFTEST.read_text())
    (tmp_path / "pytest.ini").write_text("[pytest]\nmarkers =\n    model: heavy\n")
    (tmp_path / "test_sample.py").write_text(
        textwrap.dedent(
            """
            import pytest

            @pytest.mark.model
            def test_heavy():
                pass

            def test_light():
                pass
            """
        )
    )
    result = subprocess.run(  # fixed argv, no shell
        [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", *args],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    return result.stdout


@pytest.mark.parametrize(
    ("args", "summary"),
    [
        ((), "1 passed, 1 skipped"),
        (("-m", "not e2e"), "1 passed, 1 skipped"),
        (("-m", "not model"), "1 passed, 1 deselected"),
        (("-m", "model"), "1 passed, 1 deselected"),
        (("-m", "model or not e2e"), "2 passed"),
    ],
)
def test_model_tests_are_skipped_unless_the_mark_expression_names_them(
    tmp_path, args, summary
):
    assert summary in _run_pytest_in_scratch(tmp_path, *args)
