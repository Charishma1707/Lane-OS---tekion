"""Scheduling Agent: runs the OR-Tools solver and explains what changed.

Never uses an LLM: technician, bay, slot and ETA all come from the CP-SAT result, which is re-validated
by plain Python before it is returned.
"""
from dataclasses import dataclass

from models.twin import JobState, TwinSnapshot
from models.workflow import JobChange, Placement, SolverInfo
from tools.scheduler import solver, validate
from tools.scheduler.model import Assignment, BaySpec, JobSpec, ScheduleResult, TechSpec
from utils.clock import fmt_minute


@dataclass
class PlanOutcome:
    """The solver result, the job changes it implies, solver statistics and any rule violations."""
    result: ScheduleResult
    changes: list[JobChange]
    info: SolverInfo
    violations: list[str]

    @property
    def ok(self) -> bool:
        return self.result.status in {"optimal", "feasible"} and not self.violations


class SchedulingAgent:
    """Runs the OR-Tools solver and checks its plan independently before it is used."""

    def __init__(self, time_limit_sec: float):
        self._time_limit = time_limit_sec

    def plan(
        self,
        snapshot: TwinSnapshot,
        jobs: list[JobSpec],
        techs: list[TechSpec],
        bays: list[BaySpec],
        focus_job_id: str | None = None,
        reasons: dict[str, str] | None = None,
        new_jobs: list[JobState] | None = None,
    ) -> PlanOutcome:
        """Solve the day, validate the plan and describe what changed for each job."""
        result = solver.solve(jobs, techs, bays, time_limit_sec=self._time_limit)
        info = SolverInfo(status=result.status, objective=result.objective, wallMs=result.wall_ms, jobsPlanned=len(result.assignments))
        if result.status == "infeasible":
            return PlanOutcome(result, [], info, [result.reason or "infeasible"])

        violations = validate.find_violations(jobs, techs, bays, result.assignments)
        changes = self._diff(snapshot, result.assignments, focus_job_id, reasons or {}, new_jobs or [])
        return PlanOutcome(result, changes, info, violations)

    # ---- explanation --------------------------------------------------------------------------------

    def _diff(self, snapshot: TwinSnapshot, plan: dict[str, Assignment], focus: str | None,
              reasons: dict[str, str], new_jobs: list[JobState]) -> list[JobChange]:
        tech_names = {t.id: t.name for t in snapshot.technicians}
        bay_codes = {b.id: b.code for b in snapshot.bays}
        previous = {j.appointmentId: j for j in [*snapshot.jobs, *new_jobs]}
        changes: list[JobChange] = []

        for job_id, after in plan.items():
            job = previous[job_id]
            before = self._placement(job)
            moved = before is None or (before.techId, before.bayId, before.startMin) != (after.tech_id, after.bay_id, after.start_min)
            if not moved and job_id != focus:
                continue
            changes.append(JobChange(
                appointmentId=job_id, before=before,
                after=Placement(appointmentId=job_id, techId=after.tech_id, bayId=after.bay_id, startMin=after.start_min, endMin=after.end_min),
                explanation=self._sentence(job, before, after, tech_names, bay_codes, reasons.get(job_id)),
            ))
        changes.sort(key=lambda c: c.appointmentId != focus)  # the customer's job first
        return changes

    @staticmethod
    def _placement(job: JobState) -> Placement | None:
        if not (job.techId and job.bayId and job.startMin is not None and job.endMin is not None):
            return None
        return Placement(appointmentId=job.appointmentId, techId=job.techId, bayId=job.bayId, startMin=job.startMin, endMin=job.endMin)

    @staticmethod
    def _sentence(job: JobState, before: Placement | None, after: Assignment,
                  tech_names: dict[str, str], bay_codes: dict[str, str], reason: str | None) -> str:
        new_tech, new_bay = tech_names.get(after.tech_id, after.tech_id), bay_codes.get(after.bay_id, after.bay_id)
        if before is None:
            text = f"Scheduled with {new_tech} in {new_bay}, {fmt_minute(after.start_min)} to {fmt_minute(after.end_min)}."
        else:
            parts = []
            if before.techId != after.tech_id:
                parts.append(f"technician {tech_names.get(before.techId, '?')} to {new_tech}")
            if before.bayId != after.bay_id:
                parts.append(f"{bay_codes.get(before.bayId, '?')} to {new_bay}")
            if before.startMin != after.start_min:
                parts.append(f"start {fmt_minute(before.startMin)} to {fmt_minute(after.start_min)}")
            delta = after.end_min - before.endMin
            text = (", ".join(parts) or "same technician, bay and slot") + f"; finish {fmt_minute(after.end_min)} ({delta:+d} min)."
        return f"{text} {reason}".strip() if reason else text
