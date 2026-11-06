"""Fakes for the Rule Engine's heavy dependencies and upstreams. conftest.py wires them in.

Test modules import helpers from here (`from fakes import ...`), never from conftest.
All data is synthetic.
"""

import json
from dataclasses import dataclass, field

import httpx
import httpx2
from anthropic.types import Message, TextBlock, ToolUseBlock, Usage

# Captured at import, before any test patches `httpx.AsyncClient`.
REAL_ASYNC_CLIENT = httpx.AsyncClient
MODEL_NAME = "de_core_news_md"
CLAUDE_URL = "https://api.anthropic.com/v1/messages"


# ── spaCy ────────────────────────────────────────────────────────────────────


class FakeMorph:
    def __init__(self, features: dict[str, str] | None = None):
        self._features = dict(features or {})

    def get(self, key: str) -> list[str]:
        return [self._features[key]] if key in self._features else []


@dataclass
class FakeToken:
    text: str
    lemma_: str
    pos_: str
    morph: FakeMorph = field(default_factory=FakeMorph)


class UnknownTextError(LookupError):
    """The fake nlp was asked for a text no test registered."""


# Synthetic analyses. A test adds its own with `fake_nlp.analyses[text] = [FakeToken(...)]`.
DEFAULT_ANALYSES = {
    "spielt": [
        FakeToken(
            "spielt", "spielen", "VERB", FakeMorph({"Tense": "Pres", "Person": "3"})
        ),
    ],
    "ist": [
        FakeToken("ist", "sein", "AUX", FakeMorph({"Tense": "Pres", "Person": "3"})),
    ],
    "Kind": [
        FakeToken(
            "Kind", "Kind", "NOUN", FakeMorph({"Gender": "Neut", "Number": "Sing"})
        ),
    ],
    "und": [FakeToken("und", "und", "CCONJ")],
}


class FakeNLP:
    def __init__(self):
        self.analyses = {k: list(v) for k, v in DEFAULT_ANALYSES.items()}
        self.calls: list[str] = []

    def __call__(self, text: str) -> list[FakeToken]:
        self.calls.append(text)
        if text not in self.analyses:
            raise UnknownTextError(f"fake nlp has no analysis for {text!r}")
        return list(self.analyses[text])


class FakeSpacy:
    """Stands in for `spacy.load`. Set `fail_on_load = True` to make any load raise."""

    def __init__(self):
        self.nlp = FakeNLP()
        self.loads: list[str] = []
        self.fail_on_load = False

    def load(self, name, *args, **kwargs):
        self.loads.append(name)
        if self.fail_on_load:
            raise AssertionError(
                "spacy.load was called, but this test forbids loading the model"
            )
        if name != MODEL_NAME:
            raise AssertionError(f"unexpected spacy.load({name!r})")
        return self.nlp


# ── german_nouns ─────────────────────────────────────────────────────────────

DEFAULT_NOUNS = {
    "Kind": [
        {
            "genus": "n",
            "flexion": {
                "nominativ singular": "Kind",
                "akkusativ singular": "Kind",
                "dativ singular": "Kind",
                "genitiv singular": "Kindes",
                "nominativ plural": "Kinder",
                "akkusativ plural": "Kinder",
                "dativ plural": "Kindern",
                "genitiv plural": "Kinder",
            },
        }
    ],
}


class FakeNouns:
    def __init__(self, table: dict[str, list[dict]]):
        self.table = table

    def __getitem__(self, lemma: str) -> list[dict]:
        return self.table.get(lemma, [])


# ── httpx ────────────────────────────────────────────────────────────────────


class FakeHTTP:
    """Records every request any `httpx.AsyncClient` makes; `handler` answers them.

    The default handler raises AssertionError, so an unplanned outbound call is visible.
    """

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.clients: list[dict] = []
        self.handler = self._unexpected

    @staticmethod
    def _unexpected(request: httpx.Request) -> httpx.Response:
        raise AssertionError(
            f"unexpected outbound request: {request.method} {request.url}"
        )

    def dispatch(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.handler(request)

    def respond(self, status: int = 200, **kwargs) -> None:
        """Answer every request with one fixed response (`json=`, `text=` or `content=`)."""
        self.handler = lambda request: httpx.Response(status, **kwargs)

    def fail(self, exc_factory) -> None:
        """Raise `exc_factory(request)` for every request."""

        def handler(request):
            raise exc_factory(request)

        self.handler = handler


def make_async_client_class(recorder: FakeHTTP):
    class RecordingAsyncClient(REAL_ASYNC_CLIENT):
        def __init__(self, *args, **kwargs):
            recorder.clients.append(dict(kwargs))
            kwargs["transport"] = httpx.MockTransport(recorder.dispatch)
            super().__init__(*args, **kwargs)

    return RecordingAsyncClient


# ── anthropic ────────────────────────────────────────────────────────────────


def claude_message(*blocks, stop_reason: str = "end_turn") -> Message:
    """A real `anthropic.types.Message` with the given content blocks and `stop_reason` (one of
    anthropic 1.3.0's `StopReason` literals; pydantic rejects anything else)."""
    return Message(
        id="msg_synthetic",
        type="message",
        role="assistant",
        model="claude-haiku-4-5-20251001",
        content=list(blocks),
        stop_reason=stop_reason,
        stop_sequence=None,
        usage=Usage(input_tokens=1, output_tokens=1),
    )


def text_block(text: str) -> TextBlock:
    return TextBlock(type="text", text=text)


def examples_text_block(pairs: list[dict]) -> TextBlock:
    """What Claude returns for `/examples` under R11's structured output: a text block holding the
    schema's root object, `{"examples": [{de, en}, ...]}`, as raw JSON (no fences)."""
    return text_block(json.dumps({"examples": pairs}, ensure_ascii=False))


def tool_use_block() -> ToolUseBlock:
    return ToolUseBlock(
        type="tool_use", id="toolu_synthetic", name="synthetic_tool", input={}
    )


def claude_request() -> httpx2.Request:
    """The SDK's own request type: anthropic 1.3.0 is built on httpx2, not httpx."""
    return httpx2.Request("POST", CLAUDE_URL)


def claude_response(status: int) -> httpx2.Response:
    return httpx2.Response(status, request=claude_request())


class FakeClaude:
    """Records every `messages.create` call; `respond(kwargs)` returns a Message, or an exception
    to raise. The default raises AssertionError, so an unplanned call is visible."""

    def __init__(self):
        self.clients: list[dict] = []
        self.calls: list[dict] = []
        self.respond = self._unexpected

    @staticmethod
    def _unexpected(kwargs):
        raise AssertionError("unexpected Claude call")

    def reply(self, message: Message) -> None:
        self.respond = lambda kwargs: message

    def fail(self, exc: BaseException) -> None:
        self.respond = lambda kwargs: exc


class _FakeMessages:
    def __init__(self, recorder: FakeClaude):
        self._recorder = recorder

    async def create(self, **kwargs):
        self._recorder.calls.append(kwargs)
        result = self._recorder.respond(kwargs)
        if isinstance(result, BaseException):
            raise result
        return result


def make_anthropic_class(recorder: FakeClaude):
    class FakeAsyncAnthropic:
        def __init__(self, *args, **kwargs):
            recorder.clients.append(dict(kwargs))
            self.messages = _FakeMessages(recorder)

        async def close(self):
            return None

    return FakeAsyncAnthropic
