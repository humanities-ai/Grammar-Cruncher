"""A fixed-window request counter per identity (R8)."""

import time


class FixedWindowLimiter:
    """Allow each identity its first `limit` calls in every fixed window.

    Windows are aligned to the clock (`clock() // window_s`), the same for every identity. Only the
    current window's counters are kept: the first call after a rollover drops all older ones, so the
    table never outgrows the identities seen in one window.

    State is in this process only. That is correct for the single uvicorn worker the service runs
    (R13); with more workers each would count on its own and the effective limit would multiply.
    The event loop runs `allow` without yielding, so no lock is needed.
    """

    def __init__(self, limit: int, window_s: float = 60.0, clock=time.monotonic):
        self._limit = limit
        self._window_s = window_s
        self._clock = clock
        self._window: float | None = None
        self._counts: dict[str, int] = {}

    def allow(self, identity: str) -> bool:
        window = self._clock() // self._window_s
        if window != self._window:
            self._window = window
            self._counts = {}
        count = self._counts.get(identity, 0)
        if count >= self._limit:
            return False
        self._counts[identity] = count + 1
        return True
