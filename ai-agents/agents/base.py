"""Shared helper for agents: timing one step and turning it into a log step."""
import time

from models.workflow import LogStep


class StepTimer:
    """Measures one agent step and turns it into a `LogStep` the dealer's agent monitor can show."""

    def __init__(self, agent: str, step: str):
        self.agent, self.step = agent, step
        self._started = time.perf_counter()

    def finish(self, summary: str, input: dict | None = None, output: dict | None = None) -> LogStep:
        elapsed = int((time.perf_counter() - self._started) * 1000)
        return LogStep(agent=self.agent, step=self.step, summary=summary, durationMs=elapsed, input=input, output=output)

