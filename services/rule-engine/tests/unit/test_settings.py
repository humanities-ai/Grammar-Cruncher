"""`Settings.from_env`: defaults, parsing and refusals (plan.md T3.1; R3, R4, R10, R13, R14).

- The defaults are design.md's "Settings" table.
- `CORS_ORIGINS` is comma-separated, with spaces allowed; set but empty means no origins (R3).
- R14: production with a non-empty `CORS_ORIGINS` refuses, and so does production with it unset
  (OQ6.2). An unknown `RULES_ENV` refuses (OQ6.3), and so does a limit that isn't an integer.
  Every refusal is a `SettingsError`, a `ValueError`, naming the variable.
- R13: keys come only from the mapping passed in. `from_env` never reads `os.environ` itself, and
  never reads a file.

`rules.settings` is imported inside each test, so until it exists every test here fails on
`ModuleNotFoundError: No module named 'rules.settings'`, not in a fixture. All values are synthetic.
"""

import builtins
import dataclasses
import importlib
import io
import os
import pathlib

import dotenv
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

DEV_ORIGINS = ("http://localhost:3000", "http://localhost:3001")
DEFAULTS = {
    "rules_env": "development",
    "cors_origins": DEV_ORIGINS,
    "anthropic_model": "claude-haiku-4-5-20251001",
    "max_spelling_len": 100,
    "max_text_len": 300,
    "rate_limit_per_min": 120,
    "identity_header": "X-Remote-User",
    "wikimedia_contact": "webmaster@ufl.edu",
}
KEY_FIELDS = ("deepl_api_key", "anthropic_api_key")
FIELDS = set(DEFAULTS) | set(KEY_FIELDS)

# Every variable set, to values unlike the defaults. Production with an explicit empty CORS list is
# the one valid production setup.
FULL_ENV = {
    "RULES_ENV": "production",
    "CORS_ORIGINS": "",
    "ANTHROPIC_MODEL": "claude-synthetic-model-for-tests",
    "DEEPL_API_KEY": "synthetic-deepl-key:fx",
    "ANTHROPIC_API_KEY": "synthetic-anthropic-key",
    "MAX_SPELLING_LEN": "64",
    "MAX_TEXT_LEN": "250",
    "RATE_LIMIT_PER_MIN": "30",
    "IDENTITY_HEADER": "X-Synthetic-User",
    "WIKIMEDIA_CONTACT": "rules-tests@example.org",
}
FULL_EXPECTED = {
    "rules_env": "production",
    "cors_origins": (),
    "anthropic_model": "claude-synthetic-model-for-tests",
    "deepl_api_key": "synthetic-deepl-key:fx",
    "anthropic_api_key": "synthetic-anthropic-key",
    "max_spelling_len": 64,
    "max_text_len": 250,
    "rate_limit_per_min": 30,
    "identity_header": "X-Synthetic-User",
    "wikimedia_contact": "rules-tests@example.org",
}


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


def settings_module():
    return importlib.import_module("rules.settings")


def from_env(env):
    return settings_module().Settings.from_env(env)


def refusal(env, variable):
    mod = settings_module()
    assert issubclass(mod.SettingsError, ValueError)
    with pytest.raises(mod.SettingsError, match=variable):
        mod.Settings.from_env(env)


# ── Shape and defaults ───────────────────────────────────────────────────────


def test_settings_is_a_frozen_dataclass_with_the_pinned_fields():
    mod = settings_module()
    assert dataclasses.is_dataclass(mod.Settings)
    assert FIELDS <= {f.name for f in dataclasses.fields(mod.Settings)}
    s = mod.Settings.from_env({})
    with pytest.raises(dataclasses.FrozenInstanceError):
        s.rules_env = "production"


def test_defaults_are_design_md_s_table():
    s = from_env({})
    for name, value in DEFAULTS.items():
        assert getattr(s, name) == value, name
    assert isinstance(s.cors_origins, tuple)
    for name in ("max_spelling_len", "max_text_len", "rate_limit_per_min"):
        assert type(getattr(s, name)) is int, name
    for name in KEY_FIELDS:
        assert getattr(s, name) in ("", None), f"{name} defaults to empty (no_key)"
    assert s.production is False


def test_every_variable_overrides_its_default():
    s = from_env(FULL_ENV)
    for name, value in FULL_EXPECTED.items():
        assert getattr(s, name) == value, name
    assert s.production is True


def test_anthropic_model_default_and_override():
    """R10: the model id is configuration, defaulting to today's id."""
    assert from_env({}).anthropic_model == "claude-haiku-4-5-20251001"
    assert (
        from_env({"ANTHROPIC_MODEL": "claude-synthetic-x"}).anthropic_model
        == "claude-synthetic-x"
    )


@pytest.mark.parametrize("rules_env", ["development", "production"])
def test_production_property_follows_rules_env(rules_env):
    s = from_env({"RULES_ENV": rules_env, "CORS_ORIGINS": ""})
    assert s.rules_env == rules_env
    assert s.production is (rules_env == "production")


# ── CORS_ORIGINS parsing (R3) ────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("http://a.test", ("http://a.test",)),
        ("http://a.test,http://b.test", ("http://a.test", "http://b.test")),
        (
            " http://a.test , http://b.test,  http://c.test ",
            ("http://a.test", "http://b.test", "http://c.test"),
        ),
        ("http://a.test,", ("http://a.test",)),
        ("", ()),
        ("   ", ()),
    ],
    ids=["one", "two", "spaces", "trailing-comma", "explicit-empty", "blank"],
)
def test_cors_origins_parsing(raw, expected):
    assert from_env({"CORS_ORIGINS": raw}).cors_origins == expected


def test_property_cors_origins_round_trip():
    """Any list of origins, joined with commas and optional spaces, parses back to itself."""
    parse = settings_module().Settings.from_env
    origins = st.lists(
        st.from_regex(
            r"https?://[a-z][a-z0-9-]{0,12}\.test(:[1-9][0-9]{1,4})?", fullmatch=True
        ),
        max_size=5,
        unique=True,
    )
    separators = st.sampled_from([",", ", ", " ,", " , ", ",  "])

    @settings(max_examples=60, deadline=None)
    @given(origins=origins, sep=separators, pad=st.sampled_from(["", " ", "  "]))
    def check(origins, sep, pad):
        raw = pad + sep.join(origins) + pad
        assert parse({"CORS_ORIGINS": raw}).cors_origins == tuple(origins)

    check()


# ── Refusals (R14, OQ6.2, OQ6.3, bad integers) ───────────────────────────────


@pytest.mark.parametrize(
    "origins",
    ["http://localhost:3000", "http://a.test,http://b.test", " http://a.test "],
)
def test_production_with_cors_origins_refuses(origins):
    refusal({"RULES_ENV": "production", "CORS_ORIGINS": origins}, "CORS_ORIGINS")


def test_production_with_cors_origins_unset_refuses():
    """OQ6.2: production has to say `CORS_ORIGINS=` explicitly; the dev default never applies."""
    refusal({"RULES_ENV": "production"}, "CORS_ORIGINS")


def test_production_with_explicit_empty_cors_origins_starts():
    assert from_env({"RULES_ENV": "production", "CORS_ORIGINS": ""}).cors_origins == ()


def test_development_may_set_cors_origins():
    assert from_env(
        {"RULES_ENV": "development", "CORS_ORIGINS": "http://a.test"}
    ).cors_origins == ("http://a.test",)


@pytest.mark.parametrize("rules_env", ["prod", "staging", "test", "developmentx"])
def test_unknown_rules_env_refuses(rules_env):
    refusal({"RULES_ENV": rules_env, "CORS_ORIGINS": ""}, "RULES_ENV")


@pytest.mark.parametrize(
    "variable", ["MAX_SPELLING_LEN", "MAX_TEXT_LEN", "RATE_LIMIT_PER_MIN"]
)
@pytest.mark.parametrize("value", ["abc", "12.5", "1e3", "ten"])
def test_non_integer_limit_refuses(variable, value):
    refusal({variable: value}, variable)


# ── Only the mapping, never a file (R13) ─────────────────────────────────────


def test_from_env_reads_only_the_mapping_it_is_given(monkeypatch):
    """Keys (and everything else) set in the process environment don't leak into `from_env({})`."""
    for name, value in FULL_ENV.items():
        monkeypatch.setenv(name, value)
    s = from_env({})
    for name, value in DEFAULTS.items():
        assert getattr(s, name) == value, name
    for name in KEY_FIELDS:
        assert getattr(s, name) in ("", None), f"{name} came from os.environ"


def test_from_env_keys_come_from_the_mapping():
    s = from_env(
        {"DEEPL_API_KEY": "synthetic-a:fx", "ANTHROPIC_API_KEY": "synthetic-b"}
    )
    assert s.deepl_api_key == "synthetic-a:fx"
    assert s.anthropic_api_key == "synthetic-b"


def test_from_env_never_reads_files(monkeypatch):
    mod = settings_module()
    reads = []

    def recording(name, original):
        def wrapper(*args, **kwargs):
            reads.append((name, args[:1]))
            return original(*args, **kwargs)

        return wrapper

    targets = [
        (builtins, "open"),
        (io, "open"),
        (os, "open"),
        (pathlib.Path, "open"),
        (pathlib.Path, "read_text"),
        (pathlib.Path, "read_bytes"),
        (dotenv, "load_dotenv"),
        (dotenv, "dotenv_values"),
        (dotenv, "find_dotenv"),
    ]
    for owner, attr in targets:
        monkeypatch.setattr(
            owner,
            attr,
            recording(
                f"{getattr(owner, '__name__', owner)}.{attr}", getattr(owner, attr)
            ),
        )

    mod.Settings.from_env(FULL_ENV)
    mod.Settings.from_env({})
    with pytest.raises(mod.SettingsError):
        mod.Settings.from_env({"RULES_ENV": "production"})

    assert reads == []
