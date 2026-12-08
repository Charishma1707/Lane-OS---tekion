"""Analytics Agent: measures what a workflow run actually did, so dashboards show facts, not claims.

Everything here is read from the run itself: the steps the agents took, how long they took, and whether a person
still has to act. There are no assumed baselines or estimated savings; the dashboard compares recorded runs only.
"""
from models.workflow import Decision, LogStep


class AnalyticsAgent:
    """Summarises a finished workflow run for the admin monitor: what was automated and how long it took."""

    def summarize(self, decision: Decision, steps: list[LogStep], event_type: str) -> dict:
        """Return elapsed time, the steps the agents did and the human steps still needed for this decision."""
        elapsed_ms = sum(s.durationMs for s in steps)
        primary = decision.primary
        tech_changed = bool(primary and primary.before and primary.before.techId != primary.after.techId)
        bay_changed = bool(primary and primary.before and primary.before.bayId != primary.after.bayId)

        automated = {
            "checked part sources": bool(decision.partOptions),
            "reassigned technician": tech_changed,
            "moved bay": bay_changed,
            "updated ETA": primary is not None,
            "wrote customer message": decision.customerMessage is not None,
        }
        human_steps = 1 if decision.requiresApproval else 0
        return {
            "eventType": event_type,
            "automatedSteps": [name for name, done in automated.items() if done],
            "manualStepsRemaining": human_steps,
            "agentElapsedMs": elapsed_ms,
            "agentSteps": len(steps),
            "replanAutomatic": not decision.requiresApproval,
        }
