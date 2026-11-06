"""R8: per-identity rate limit on the paid endpoints, production only (plan.md T5.1).

`FixedWindowLimiter(limit, window_s=60.0, clock=time.monotonic).allow(identity) -> bool`
(plan.md "Interfaces"). Readings, from design.md "State machine" and the plan's property:
  - windows are fixed and aligned to the clock: an event at time t is in window `t // window_s`,
    for every identity alike (the property counts per (identity, window));
  - within a window an identity gets exactly its first `limit` calls; `count == limit` denies until
    the window rolls over, so a denial changes nothing;
  - only the current window's counters are kept: after a rollover, no earlier identity is reachable
    from the limiter.

Over HTTP (requirements.md R8, OQ6.1, OQ6.5):
  - in production, `/translate` and `/examples` share one counter per identity, read from the
    `IDENTITY_HEADER` header (default `X-Remote-User`), sized by `RATE_LIMIT_PER_MIN`;
  - past the limit: 429 with exactly `{"error": "rate_limited"}` and no upstream call;
  - a missing or empty identity header: 401 (status only), before any upstream call;
  - a 422 doesn't count; a degraded 200 (`no_key`) does, because it was a request;
  - in dev there's no limit and no header is needed; `/word-info` and `/paradigm` are never limited;
  - `create_app(..., limiter=...)` uses an injected limiter as it is.

Whether a 429 consumes a slot can't be observed in a fixed window (the count is already at the
limit, and the next window starts from zero), so it is pinned only through the property: denials
never change which later calls are allowed. A 401 has no identity, so it has no slot to consume.
Upstreams are the conftest seams; their default handlers fail the test if called. All synthetic.
"""

import gc
import importlib
import inspect
import json
import time
import types

import anthropic
import httpx
import pytest
from fakes import claude_message, text_block
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

HEADER = "X-Remote-User"
OTHER_HEADER = "X-Synthetic-User"
DEEPL_KEY = "synthetic-deepl-key:fx"
CLAUDE_KEY = "synthetic-anthropic-key"
KEYS = {"DEEPL_API_KEY": DEEPL_KEY, "ANTHROPIC_API_KEY": CLAUDE_KEY}
PRODUCTION = {"RULES_ENV": "production", "CORS_ORIGINS": ""}
RATE_LIMITED = {"error": "rate_limited"}
TRANSLATION = {"translation": "synthetic translation", "error": None}
PAIRS = [{"de": f"Das Kind spielt {i}.", "en": f"Synthetic {i}."} for i in range(3)]
PAID = ["/translate", "/examples"]
TEXT = "Das Kind spielt"


@pytest.fixture(autouse=True)
def _fresh_modules(load_main):
    """load_main drops any cached `main`/`rules*` before and after each test."""


def limiter_class():
    return importlib.import_module("rules.ratelimit").FixedWindowLimiter


class FakeClock:
    def __init__(self, now: float = 0.0):
        self.now = now

    def __call__(self) -> float:
        return self.now


# ── FixedWindowLimiter ───────────────────────────────────────────────────────


def test_allows_up_to_the_limit_then_denies():
    limiter = limiter_class()(3, window_s=60.0, clock=FakeClock())
    assert [limiter.allow("student-a") for _ in range(5)] == [
        True,
        True,
        True,
        False,
        False,
    ]


def test_denial_lasts_until_the_window_rolls_over():
    clock = FakeClock(0.0)
    limiter = limiter_class()(2, window_s=60.0, clock=clock)
    assert limiter.allow("student-a") and limiter.allow("student-a")
    for now in (1.0, 30.0, 59.999):
        clock.now = now
        assert limiter.allow("student-a") is False, f"allowed at t={now}"
    clock.now = 60.0
    assert [limiter.allow("student-a") for _ in range(3)] == [True, True, False]


def test_windows_are_aligned_to_the_clock_not_to_the_first_call():
    clock = FakeClock(50.0)  # window [0, 60)
    limiter = limiter_class()(1, window_s=60.0, clock=clock)
    assert limiter.allow("student-a") is True
    assert limiter.allow("student-a") is False
    clock.now = 61.0  # 11 s later, but a new window
    assert limiter.allow("student-a") is True


def test_a_long_gap_starts_a_fresh_window():
    clock = FakeClock(0.0)
    limiter = limiter_class()(1, window_s=60.0, clock=clock)
    assert limiter.allow("student-a") is True
    clock.now = 600.0
    assert limiter.allow("student-a") is True
    assert limiter.allow("student-a") is False


def test_identities_are_counted_separately():
    limiter = limiter_class()(1, window_s=60.0, clock=FakeClock())
    assert limiter.allow("student-a") is True
    assert limiter.allow("student-a") is False
    assert limiter.allow("student-b") is True
    assert limiter.allow("student-b") is False


def test_default_window_is_sixty_seconds():
    clock = FakeClock(0.0)
    limiter = limiter_class()(1, clock=clock)
    assert limiter.allow("student-a") is True
    clock.now = 59.0
    assert limiter.allow("student-a") is False
    clock.now = 60.0
    assert limiter.allow("student-a") is True


def test_default_clock_is_monotonic():
    params = inspect.signature(limiter_class()).parameters
    assert params["window_s"].default == 60.0
    assert params["clock"].default is time.monotonic


def reachable_strings(root, skip) -> set[str]:
    """Every str reachable from `root`'s object graph (not through types, modules or code)."""
    opaque = (
        type,
        types.ModuleType,
        types.FunctionType,
        types.BuiltinFunctionType,
        types.MethodType,
        types.CodeType,
    )
    seen, found, stack = set(), set(), [root]
    while stack:
        obj = stack.pop()
        if id(obj) in seen or obj is skip:
            continue
        seen.add(id(obj))
        if isinstance(obj, str):
            found.add(obj)
        elif not isinstance(obj, opaque):
            stack.extend(gc.get_referents(obj))
            # gc.get_referents misses two things on 3.12: the str keys of a dict (they can't form
            # cycles) and instance attributes kept inline rather than in a __dict__.
            if isinstance(obj, dict):
                stack.extend(obj.keys())
            if isinstance(getattr(obj, "__dict__", None), dict):
                stack.append(vars(obj))
    return found


def test_old_windows_are_pruned():
    clock = FakeClock(0.0)
    limiter = limiter_class()(2, window_s=60.0, clock=clock)
    old = [f"pruned-identity-{i}" for i in range(200)]
    for identity in old:
        limiter.allow(identity)
    assert set(old) <= reachable_strings(limiter, clock), (
        "the test cannot see the counters"
    )

    clock.now = 60.0
    assert limiter.allow("current-identity") is True
    kept = reachable_strings(limiter, clock) & set(old)
    assert not kept, f"{len(kept)} counters from an earlier window are still held"


# ── the property ─────────────────────────────────────────────────────────────

identities = st.sampled_from(["student-a", "student-b", "student-c"])
gaps = st.one_of(st.just(0), st.just(0), st.integers(min_value=1, max_value=90))
events = st.lists(st.tuples(identities, gaps), max_size=80)


def test_property_each_identity_gets_exactly_its_first_limit_calls_per_window():
    """For any (identity, nondecreasing time) sequence: per (identity, window), at most `limit`
    calls are allowed, and they are the first min(n, limit). Together: exactly the first ones."""

    @settings(max_examples=200, deadline=None)
    @given(
        limit=st.integers(min_value=1, max_value=5),
        window_s=st.sampled_from([1.0, 7.0, 60.0]),
        start=st.integers(min_value=0, max_value=10**6),
        events=events,
    )
    def check(limit, window_s, start, events):
        clock = FakeClock(float(start))
        limiter = limiter_class()(limit, window_s=window_s, clock=clock)
        seen: dict[tuple[str, float], int] = {}
        allowed: dict[tuple[str, float], int] = {}
        for identity, gap in events:
            clock.now += gap
            key = (identity, clock.now // window_s)
            position = seen.get(key, 0)
            seen[key] = position + 1
            got = limiter.allow(identity)
            assert got is (position < limit), (
                f"call {position + 1} for {identity} in window {key[1]} (limit {limit}): {got}"
            )
            allowed[key] = allowed.get(key, 0) + got
        assert all(n <= limit for n in allowed.values())

    check()


# ── over HTTP ────────────────────────────────────────────────────────────────


@pytest.fixture
def build(fake_nlp, fake_nouns):
    """`build(env, keys=True, **injected)`: a TestClient over `create_app(Settings.from_env(...))`
    with the seam's recording httpx client and fake Anthropic client injected."""

    def _build(env, *, keys=True, **injected):
        settings_ = importlib.import_module("rules.settings").Settings.from_env(
            {**(KEYS if keys else {}), **env}
        )
        kwargs = {
            "nlp": fake_nlp,
            "nouns": fake_nouns,
            "http": httpx.AsyncClient(timeout=8.0),
            # Without keys nothing is injected: the lifespan creates no Claude client (no_key).
            "claude": anthropic.AsyncAnthropic(api_key=CLAUDE_KEY) if keys else None,
        }
        kwargs.update(injected)
        app = importlib.import_module("rules.app").create_app(settings_, **kwargs)
        return TestClient(app, raise_server_exceptions=False)

    return _build


@pytest.fixture
def answering(fake_http, fake_claude):
    """Upstreams that answer successfully. Returns `paid_calls()`: DeepL requests + Claude calls."""

    def arm():
        fake_http.respond(json={"translations": [{"text": "synthetic translation"}]})
        fake_claude.reply(claude_message(text_block(json.dumps(PAIRS))))

    arm()
    return lambda: len(fake_http.requests) + len(fake_claude.calls)


def disarm(fake_http, fake_claude):
    """From here on, any upstream call fails the test (a 500, and a recorded call)."""
    fake_http.handler = fake_http._unexpected
    fake_claude.respond = fake_claude._unexpected


def as_user(identity, header=HEADER):
    return {header: identity}


def get(client, route, identity=None, header=HEADER, text=TEXT):
    headers = {} if identity is None else as_user(identity, header)
    return client.get(route, params={"text": text}, headers=headers)


def assert_ok(route, resp):
    assert resp.status_code == 200, f"{route}: {resp.status_code} {resp.text}"
    if route == "/translate":
        assert resp.json() == TRANSLATION
    else:
        assert resp.json() == {"examples": PAIRS, "query": TEXT}


def assert_rate_limited(resp):
    assert resp.status_code == 429, f"{resp.status_code} {resp.text}"
    assert resp.json() == RATE_LIMITED


def test_paid_endpoints_share_one_counter(build, answering):
    with build({**PRODUCTION, "RATE_LIMIT_PER_MIN": "3"}) as client:
        for route in ("/translate", "/examples", "/translate"):
            assert_ok(route, get(client, route, "student-a"))
        assert_rate_limited(get(client, "/examples", "student-a"))
        assert_rate_limited(get(client, "/translate", "student-a"))
    assert answering() == 3


def test_over_the_limit_is_429_with_no_upstream_call(
    build, answering, fake_http, fake_claude
):
    with build({**PRODUCTION, "RATE_LIMIT_PER_MIN": "2"}) as client:
        assert_ok("/translate", get(client, "/translate", "student-a"))
        assert_ok("/examples", get(client, "/examples", "student-a"))
        disarm(fake_http, fake_claude)
        for route in PAID * 3:
            assert_rate_limited(get(client, route, "student-a"))
    assert len(fake_http.requests) == 1
    assert len(fake_claude.calls) == 1


def test_identities_have_their_own_counters(build, answering):
    with build({**PRODUCTION, "RATE_LIMIT_PER_MIN": "1"}) as client:
        assert_ok("/translate", get(client, "/translate", "student-a"))
        assert_rate_limited(get(client, "/translate", "student-a"))
        assert_ok("/translate", get(client, "/translate", "student-b"))
        assert_rate_limited(get(client, "/examples", "student-b"))


def test_default_limit_is_120_per_minute(build):
    """No keys, so every request is a `no_key` 200 with no upstream call; it still counts."""
    with build(PRODUCTION, keys=False) as client:
        codes = [get(client, PAID[i % 2], "student-a").status_code for i in range(121)]
    assert codes == [200] * 120 + [429]


def test_degraded_answers_count(build):
    with build({**PRODUCTION, "RATE_LIMIT_PER_MIN": "2"}, keys=False) as client:
        first = get(client, "/translate", "student-a")
        second = get(client, "/examples", "student-a")
        third = get(client, "/translate", "student-a")
    assert first.json() == {"translation": None, "error": "no_key"}
    assert second.json() == {"examples": [], "query": TEXT, "error": "no_key"}
    assert_rate_limited(third)


@pytest.mark.parametrize("route", PAID)
@pytest.mark.parametrize(
    "headers", [{}, {HEADER: ""}], ids=["missing-header", "empty-header"]
)
def test_no_identity_is_401_before_any_upstream_call(
    build, fake_http, fake_claude, route, headers
):
    with build(PRODUCTION) as client:
        resp = client.get(route, params={"text": TEXT}, headers=headers)
    assert resp.status_code == 401, f"{resp.status_code} {resp.text}"
    assert fake_http.requests == []
    assert fake_claude.calls == []


def test_401_leaves_the_identity_counters_alone(build, answering):
    with build({**PRODUCTION, "RATE_LIMIT_PER_MIN": "1"}) as client:
        for _ in range(3):
            assert get(client, "/translate").status_code == 401
            assert (
                client.get(
                    "/examples", params={"text": TEXT}, headers={HEADER: ""}
                ).status_code
                == 401
            )
        assert_ok("/translate", get(client, "/translate", "student-a"))
        assert_ok("/examples", get(client, "/examples", "student-b"))


def test_422_does_not_count(build, answering):
    """OQ6.5. Missing, empty and over-long `text` are 422s and leave the counter where it was."""
    with build(
        {**PRODUCTION, "RATE_LIMIT_PER_MIN": "2", "MAX_TEXT_LEN": "20"}
    ) as client:
        for route in PAID:
            for params in ({}, {"text": ""}, {"text": "x" * 21}):
                resp = client.get(route, params=params, headers=as_user("student-a"))
                assert resp.status_code == 422, f"{route} {params}: {resp.status_code}"
        assert_ok("/translate", get(client, "/translate", "student-a"))
        assert_ok("/examples", get(client, "/examples", "student-a"))
        assert_rate_limited(get(client, "/translate", "student-a"))
    assert answering() == 2


@pytest.mark.parametrize(
    "env", [{}, {"RULES_ENV": "development"}], ids=["unset", "development"]
)
def test_dev_has_no_limit_and_needs_no_header(build, answering, env):
    with build({**env, "RATE_LIMIT_PER_MIN": "1"}) as client:
        for route in PAID * 3:
            assert_ok(route, get(client, route))
            assert_ok(route, get(client, route, "student-a"))
    assert answering() == 12


def test_local_routes_are_never_limited(build, fake_http):
    with build({**PRODUCTION, "RATE_LIMIT_PER_MIN": "1"}, keys=False) as client:
        assert get(client, "/translate", "student-a").status_code == 200
        assert_rate_limited(get(client, "/translate", "student-a"))
        assert get(client, "/translate").status_code == 401  # production really is on
        for _ in range(3):
            for identity in (None, "student-a"):
                headers = {} if identity is None else as_user(identity)
                for route, spelling in (
                    ("/word-info", "Kind"),
                    ("/paradigm", "Kind"),
                    ("/paradigm", "und"),
                ):
                    resp = client.get(
                        route, params={"spelling": spelling}, headers=headers
                    )
                    assert resp.status_code == 200, (
                        f"{route} {identity}: {resp.status_code}"
                    )
    assert fake_http.requests == []


def test_identity_header_name_comes_from_settings(build, answering):
    env = {**PRODUCTION, "RATE_LIMIT_PER_MIN": "1", "IDENTITY_HEADER": OTHER_HEADER}
    with build(env) as client:
        assert get(client, "/translate", "student-a", header=HEADER).status_code == 401
        assert_ok(
            "/translate", get(client, "/translate", "student-a", header=OTHER_HEADER)
        )
        both = {OTHER_HEADER: "student-a", HEADER: "someone-else"}
        assert_rate_limited(
            client.get("/translate", params={"text": TEXT}, headers=both)
        )
    assert answering() == 1


def test_injected_limiter_is_used_and_its_window_rolls_over(build, answering):
    clock = FakeClock(0.0)
    limiter = limiter_class()(2, window_s=60.0, clock=clock)
    with build(
        PRODUCTION, limiter=limiter
    ) as client:  # settings say 120; the limiter says 2
        assert_ok("/translate", get(client, "/translate", "student-a"))
        assert_ok("/examples", get(client, "/examples", "student-a"))
        assert_rate_limited(get(client, "/translate", "student-a"))
        clock.now = 60.0
        assert_ok("/translate", get(client, "/translate", "student-a"))
    assert answering() == 3


def test_limit_from_the_process_environment(monkeypatch, rule_engine):
    """`uvicorn main:app` builds Settings from os.environ (T5.2's own curl check, in-process)."""
    for name, value in {**PRODUCTION, "RATE_LIMIT_PER_MIN": "2"}.items():
        monkeypatch.setenv(name, value)
    with rule_engine() as client:
        codes = [get(client, "/translate", "t1").status_code for _ in range(3)]
        anonymous = get(client, "/translate").status_code
    assert codes == [200, 200, 429]
    assert anonymous == 401
