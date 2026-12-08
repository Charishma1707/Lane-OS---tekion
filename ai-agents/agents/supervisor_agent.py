"""Supervisor Agent: routing and policy. It owns WHEN a human must approve; the LangGraph workflow owns the order.

Policy: auto-replan only when confidence >= threshold. Safety-critical parts, large
spend and inter-dealer transfers ALWAYS go to a human, whatever the confidence.
"""
from dataclasses import dataclass, field

from models.twin import PartInfo
from models.workflow import PartOption
from tools.scheduler.model import ScheduleResult

SOLVER_QUALITY = {"optimal": 1.0, "feasible": 0.9, "infeasible": 0.0}
FIT_WEIGHT, SOLVER_WEIGHT, SOURCE_WEIGHT = 0.2, 0.5, 0.3
# When the diagnosis evidence (vision + retrieval + part fit) is known, it is part of the gate.
DIAG_WEIGHT, DIAG_SOLVER_WEIGHT, DIAG_SOURCE_WEIGHT, DIAG_FIT_WEIGHT = 0.4, 0.3, 0.2, 0.1


@dataclass
class GateResult:
    """Overall confidence, whether a person must approve, and the reasons."""
    confidence: float
    requires_approval: bool
    reasons: list[str] = field(default_factory=list)


class SupervisorAgent:
    """Plans the agent path for a trigger and decides when a plan needs human approval."""

    def __init__(self, confidence_threshold: float, spend_limit_inr: int):
        self._threshold = confidence_threshold
        self._spend_limit = spend_limit_inr

    def route(self, trigger: str, event_type: str | None) -> list[str]:
        """The agents involved, in order. Shown in the agent monitor so reviewers see the plan."""
        path = ["digital_twin", "planning"]
        if trigger == "BOOKING" or event_type in {"PARTS_DELAY", "WALK_IN"}:
            path.append("inventory")
        return [*path, "scheduling", "digital_twin_update", "supervisor_gate", "customer", "analytics"]

    def gate(
        self,
        trigger: str,
        result: ScheduleResult,
        chosen: PartOption | None,
        part: PartInfo | None,
        extra_reasons: list[str] | None = None,
        diagnosis_confidence: float | None = None,
    ) -> GateResult:
        """Blend solver, source and diagnosis confidence and apply the approval rules (threshold, spend limit)."""
        reasons = list(extra_reasons or [])
        solver_quality = SOLVER_QUALITY.get(result.status, 0.0)
        source_reliability = chosen.reliability if chosen else 1.0
        if diagnosis_confidence is None:
            confidence = round(SOLVER_WEIGHT * solver_quality + SOURCE_WEIGHT * source_reliability + FIT_WEIGHT * 1.0, 3)
        else:
            confidence = round(DIAG_WEIGHT * diagnosis_confidence + DIAG_SOLVER_WEIGHT * solver_quality
                               + DIAG_SOURCE_WEIGHT * source_reliability + DIAG_FIT_WEIGHT * 1.0, 3)

        if result.status == "infeasible":
            reasons.append(result.reason or "No feasible plan found: escalate to an advisor")
        if trigger == "DISRUPTION" and part and part.safetyCritical:
            reasons.append(f"{part.name} is safety-critical: a human must approve the part and the new plan")
        if chosen and chosen.needsApproval:
            reasons.append(f"Sourcing from {chosen.sourceName} ({chosen.sourceKind.replace('_', ' ').lower()}) needs advisor approval")
        if chosen and chosen.unitPriceInr * chosen.quantity > self._spend_limit:
            reasons.append(f"Spend of INR {chosen.unitPriceInr * chosen.quantity} exceeds the INR {self._spend_limit} auto-approval limit")
        if confidence < self._threshold:
            reasons.append(f"Confidence {confidence:.0%} is below the {self._threshold:.0%} auto-replan threshold")

        return GateResult(confidence=confidence, requires_approval=bool(reasons), reasons=reasons)
