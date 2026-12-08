"""Planning Agent: runs between diagnosis and scheduling.

Diagnosis answers "what is wrong?". Planning answers "what does fixing it demand?": how urgent it is,
how long it takes, which parts it needs and whether those parts are on the shelf. The scheduler then
turns that demand into a technician, bay and time slot.
"""
from dataclasses import dataclass, field

from models.twin import SEVERITY_WEIGHT, JobState, TwinSnapshot


@dataclass
class RepairPlan:
    """Priority, duration and parts for one job, with the parts that are out of stock."""
    severity: str
    priority_weight: int
    duration_min: int
    required_parts: list[str] = field(default_factory=list)
    missing_parts: list[str] = field(default_factory=list)  # needs sourcing, so the Inventory agent must run


class PlanningAgent:
    """Turns a job into a repair plan the scheduler and inventory steps can use."""

    def plan(self, job: JobState, snapshot: TwinSnapshot) -> RepairPlan:
        """Build the repair plan for `job` from the snapshot's parts list."""
        parts = {p.partId: p for p in snapshot.parts}
        required = [parts[pid].name for pid in job.partIds if pid in parts]
        missing = [parts[pid].name for pid in job.partIds if pid in parts and parts[pid].ownStock < 1]
        return RepairPlan(
            severity=job.severity,
            priority_weight=SEVERITY_WEIGHT.get(job.severity, 1),
            duration_min=job.durationMin,
            required_parts=required,
            missing_parts=missing,
        )
