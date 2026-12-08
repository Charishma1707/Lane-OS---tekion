"""Digital Twin Agent: the live model of bays, technicians, parts and jobs.

It answers "what does the lane look like right now?", turns that state into solver inputs, and applies a
plan back onto a copy of the state so we can show before/after without touching the real data.
"""
from models.twin import SEVERITY_WEIGHT, JobState, TwinSnapshot
from tools.scheduler.model import Assignment, BaySpec, JobSpec, TechSpec

ACTIVE_STATUSES = {"CONFIRMED", "IN_PROGRESS", "DELAYED", "PENDING"}
FOCUS_WEIGHT = 5  # a customer's own promise counts more than a bystander's


class DigitalTwinAgent:
    """Reads the workshop snapshot (jobs, technicians, bays) and turns it into solver inputs."""
    # ---- reading state ---------------------------------------------------------------------------

    def summarize(self, snapshot: TwinSnapshot) -> dict:
        """Counts of busy and free bays and technicians, active jobs and jobs waiting for parts at `nowMin`."""
        now = snapshot.nowMin
        busy_bays = {j.bayId for j in snapshot.jobs if self._is_running(j, now)}
        busy_techs = {j.techId for j in snapshot.jobs if self._is_running(j, now)}
        available_techs = [t for t in snapshot.technicians if t.available]
        return {
            "nowMin": now,
            "bays": {"total": len(snapshot.bays), "busy": len(busy_bays), "free": len(snapshot.bays) - len(busy_bays)},
            "technicians": {"available": len(available_techs), "busy": len(busy_techs), "free": len(available_techs) - len(busy_techs & {t.id for t in available_techs})},
            "activeJobs": sum(1 for j in snapshot.jobs if j.status in ACTIVE_STATUSES),
            "jobsWaitingForParts": [j.appointmentId for j in snapshot.jobs if j.partsReadyMin and j.partsReadyMin > now],
        }

    @staticmethod
    def _is_running(job: JobState, now: int) -> bool:
        return bool(job.bayId and job.techId and job.startMin is not None and job.endMin is not None
                    and job.startMin <= now < job.endMin and job.status in ACTIVE_STATUSES)

    @staticmethod
    def is_locked(job: JobState, now: int) -> bool:
        """Started or already committed jobs must not move: customers are in the building."""
        if job.status == "IN_PROGRESS":
            return True
        return bool(job.techId and job.bayId and job.startMin is not None and job.startMin < now)

    # ---- building solver inputs --------------------------------------------------------------------

    def to_scheduler_inputs(
        self,
        snapshot: TwinSnapshot,
        *,
        focus_job_id: str | None = None,
        extra_jobs: list[JobState] | None = None,
        ready_overrides: dict[str, int] | None = None,
        unavailable_techs: set[str] | None = None,
        include_pending: bool = False,
        lock_everything_else: bool = False,
        earliest_for_new: int | None = None,
    ) -> tuple[list[JobSpec], list[TechSpec], list[BaySpec]]:
        """Build the solver's jobs, technicians and bays from the snapshot, applying the given overrides."""
        now = snapshot.nowMin
        ready_overrides = ready_overrides or {}
        unavailable = unavailable_techs or set()

        techs = [
            TechSpec(t.id, set(t.skills), t.shiftStartMin, t.shiftEndMin, t.available and t.id not in unavailable,
                     set(t.languages), t.rating)
            for t in snapshot.technicians
        ]
        bays = [BaySpec(b.id, b.kind, b.available) for b in snapshot.bays]

        jobs: list[JobSpec] = []
        for job in [*snapshot.jobs, *(extra_jobs or [])]:
            if job.status in {"COMPLETED", "CANCELLED"}:
                continue
            assigned = bool(job.techId and job.bayId)
            if not assigned and not include_pending and job.appointmentId != focus_job_id:
                continue  # unassigned pending jobs only join a replan when asked to
            locked = (assigned and (self.is_locked(job, now) or (lock_everything_else and job.appointmentId != focus_job_id)))
            slot_start = job.startMin if job.startMin is not None else now
            ready = max(now, slot_start, ready_overrides.get(job.appointmentId, 0), job.partsReadyMin or 0)
            if locked:
                ready = slot_start  # committed jobs keep their exact start; "now" must not push them
            if job.appointmentId == focus_job_id and earliest_for_new is not None:
                ready = max(ready, earliest_for_new)
            jobs.append(JobSpec(
                job_id=job.appointmentId, duration=job.durationMin, skill=job.skill, bay_kind=job.bayKind,
                ready_min=ready, promised_end_min=job.promisedEndMin or job.endMin, locked=locked,
                current_tech=job.techId, current_bay=job.bayId, current_start=job.startMin,
                weight=(FOCUS_WEIGHT if job.appointmentId == focus_job_id else 1) * SEVERITY_WEIGHT.get(job.severity, 1),
                language=job.language,
            ))
        return jobs, techs, bays

    # ---- applying a plan -----------------------------------------------------------------------------

    def apply(self, snapshot: TwinSnapshot, plan: dict[str, Assignment], new_jobs: list[JobState] | None = None) -> TwinSnapshot:
        """Return a NEW snapshot with the plan applied (the input is never mutated)."""
        updated = snapshot.model_copy(deep=True)
        by_id = {j.appointmentId: j for j in updated.jobs}
        for job in new_jobs or []:
            updated.jobs.append(job.model_copy(deep=True))
            by_id[job.appointmentId] = updated.jobs[-1]
        for job_id, a in plan.items():
            job = by_id[job_id]
            job.techId, job.bayId, job.startMin, job.endMin = a.tech_id, a.bay_id, a.start_min, a.end_min
        return updated
