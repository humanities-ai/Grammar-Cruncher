"""Configuration, read once from the environment (R3, R10, R13, R14).

`Settings.from_env` takes the mapping it is given and nothing else: no `os.environ`, no files.
`main.py` loads `.env` for local dev before `create_app()` builds `Settings.from_env(os.environ)`.
"""

from collections.abc import Mapping
from dataclasses import dataclass

DEV_ORIGINS = ("http://localhost:3000", "http://localhost:3001")
ENVIRONMENTS = ("development", "production")


class SettingsError(ValueError):
    """The environment is unusable or unsafe. The message names the variable."""


def _int(env: Mapping[str, str], name: str, default: int) -> int:
    raw = env.get(name)
    if raw is None:
        return default
    try:
        return int(raw)
    except ValueError:
        raise SettingsError(f"{name} must be an integer, got {raw!r}") from None


def _origins(env: Mapping[str, str], production: bool) -> tuple[str, ...]:
    raw = env.get("CORS_ORIGINS")
    if raw is None:
        if production:
            raise SettingsError(
                "CORS_ORIGINS must be set (explicitly empty) when RULES_ENV=production"
            )
        return DEV_ORIGINS
    origins = tuple(o for o in (part.strip() for part in raw.split(",")) if o)
    if production and origins:
        raise SettingsError(
            "CORS_ORIGINS must be empty when RULES_ENV=production: the apps call /rules same-origin"
        )
    return origins


@dataclass(frozen=True)
class Settings:
    rules_env: str
    cors_origins: tuple[str, ...]
    anthropic_model: str
    deepl_api_key: str
    anthropic_api_key: str
    max_spelling_len: int
    max_text_len: int
    rate_limit_per_min: int
    identity_header: str
    wikimedia_contact: str

    @property
    def production(self) -> bool:
        return self.rules_env == "production"

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> "Settings":
        rules_env = env.get("RULES_ENV", "development")
        if rules_env not in ENVIRONMENTS:
            raise SettingsError(
                f"RULES_ENV must be one of {', '.join(ENVIRONMENTS)}, got {rules_env!r}"
            )
        return cls(
            rules_env=rules_env,
            cors_origins=_origins(env, rules_env == "production"),
            anthropic_model=env.get("ANTHROPIC_MODEL", "claude-haiku-4-5-20251001"),
            deepl_api_key=env.get("DEEPL_API_KEY", ""),
            anthropic_api_key=env.get("ANTHROPIC_API_KEY", ""),
            max_spelling_len=_int(env, "MAX_SPELLING_LEN", 100),
            max_text_len=_int(env, "MAX_TEXT_LEN", 300),
            rate_limit_per_min=_int(env, "RATE_LIMIT_PER_MIN", 120),
            identity_header=env.get("IDENTITY_HEADER", "X-Remote-User"),
            wikimedia_contact=env.get("WIKIMEDIA_CONTACT", "webmaster@ufl.edu"),
        )
