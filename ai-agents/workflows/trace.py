"""Records what each workflow step received, changed and asked the model, for the developer view.

Nothing here alters a result. Contact details, secrets and file contents are never recorded, and long
lists and texts are shortened so a run stays small enough to store.
"""
import time

from pydantic import BaseModel

from models.workflow import LogStep

MAX_TEXT = 4000
MAX_ITEMS = 15
HIDDEN = {"email", "phone", "password", "token", "apikey", "authorization", "database64"}


def clean(value, depth: int = 0):
    """A short, JSON-safe copy of anything a step may hold."""
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return value if len(value) <= MAX_TEXT else f"{value[:MAX_TEXT]}… ({len(value) - MAX_TEXT} more characters)"
    if isinstance(value, (bytes, bytearray)):
        return f"[{len(value)} bytes]"
    if depth >= 8:
        return "…"
    if isinstance(value, BaseModel):
        return clean(value.model_dump(), depth)
    if isinstance(value, dict):
        return {str(k): "[hidden]" if str(k).lower() in HIDDEN else clean(v, depth + 1) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        items = list(value)
        short = [clean(item, depth + 1) for item in items[:MAX_ITEMS]]
        return short if len(items) <= MAX_ITEMS else [*short, f"… {len(items) - MAX_ITEMS} more"]
    return clean(str(value), depth)


class RecordingProvider:
    """An AI provider that remembers what it was asked and what it answered."""

    def __init__(self, provider):
        self._provider = provider
        self.calls: list[dict] = []

    def __getattr__(self, name):
        return getattr(self._provider, name)

    def _record(self, started: float, **call):
        self.calls.append({**{k: clean(v) for k, v in call.items()}, "model": self._provider.name,
                           "durationMs": int((time.perf_counter() - started) * 1000)})

    def generate_json(self, system: str, user: str):
        started = time.perf_counter()
        answer = self._provider.generate_json(system, user)
        self._record(started, instructions=system, input=user, answer=answer)
        return answer

    def describe_image(self, image: bytes, mime_type: str, prompt: str):
        started = time.perf_counter()
        answer = self._provider.describe_image(image, mime_type, prompt)
        self._record(started, instructions=prompt, input=f"{mime_type} image, {len(image)} bytes", answer=answer)
        return answer


def traced(name: str, node, recorder: RecordingProvider | None = None):
    """Wraps a LangGraph node so its first log line carries the state it saw and what it changed."""

    def run(state):
        before = clean({k: v for k, v in state.items() if k != "steps"})
        asked = len(recorder.calls) if recorder else 0
        started = time.perf_counter()
        result = node(state) or {}
        steps = list(result.get("steps") or [])
        if not steps:
            steps = [LogStep(agent="Workflow", step=name, summary=f"The {name} step ran.",
                             durationMs=int((time.perf_counter() - started) * 1000))]
        trace = {"node": name, "changed": clean({k: v for k, v in result.items() if k != "steps"}),
                 "modelCalls": recorder.calls[asked:] if recorder else []}
        first = steps[0]
        steps[0] = first.model_copy(update={"input": {**clean(first.input or {}), "state": before},
                                            "output": {**clean(first.output or {}), "trace": trace}})
        return {**result, "steps": steps}

    return run
