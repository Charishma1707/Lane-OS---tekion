"""State passed between LangGraph nodes. Nodes return only the keys they change."""
import operator
from typing import Annotated, TypedDict

from agents.scheduling_agent import PlanOutcome
from models.twin import JobState, PartInfo, TwinSnapshot
from models.workflow import CustomerInfo, Decision, DisruptionEvent, LogStep, PartOption


class WorkflowState(TypedDict, total=False):
    """State passed between the booking and reschedule graph's nodes."""
    # inputs
    trigger: str  # BOOKING | DISRUPTION
    event: DisruptionEvent | None
    new_job: JobState | None  # booking job or walk-in job
    preferred_start: int | None
    snapshot: TwinSnapshot
    customer: CustomerInfo

    # working data
    focus_job_id: str | None
    part: PartInfo | None
    part_options: list[PartOption]
    chosen_part: PartOption | None
    ready_overrides: dict[str, int]
    reasons: dict[str, str]
    outcome: PlanOutcome | None
    updated_snapshot: TwinSnapshot | None
    gate_reasons: list[str]

    # outputs
    decision: Decision | None
    steps: Annotated[list[LogStep], operator.add]
    error: str | None
