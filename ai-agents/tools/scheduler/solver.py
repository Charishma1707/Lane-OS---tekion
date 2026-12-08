"""Service-lane scheduler built on Google OR-Tools CP-SAT.

For every job it decides a technician, a service bay and a start minute. An LLM never produces
schedules or ETAs; this module does, and its output is validated against the same constraints.

Model
  * start_j in [ready_j, horizon - duration_j]
  * exactly one technician who has the skill and a shift window covering the job
  * exactly one compatible bay (kind matches, or a GENERAL bay)
  * NoOverlap per technician and per bay (optional intervals)
  * locked jobs keep their technician, bay and start
Objective (minimise)
  * TARDY_WEIGHT  x weighted minutes finishing after the promised time (protects customer promises)
  * CHURN_WEIGHT  x each technician or bay change (stability: do not reshuffle needlessly)
  * START_WEIGHT  x start minute (keeps bays busy early, so idle time stays small)
  * preferences, for a job that still needs a technician. Each is counted in minutes of waiting it is worth:
      LANGUAGE_PENALTY  the technician does not speak the customer's language
      STAR_PENALTY      per star below 5 (a technician with no ratings counts as UNRATED_STARS)
      load              1 for every LOAD_MINUTES_PER_POINT minutes the technician already has that day
    A job that already has a usable technician gets none, so nobody is reshuffled just for a preference.
"""
from ortools.sat.python import cp_model

from tools.scheduler.model import DAY_MINUTES, Assignment, BaySpec, JobSpec, ScheduleResult, TechSpec

TARDY_WEIGHT = 10
CHURN_WEIGHT = 20
START_WEIGHT = 1
LANGUAGE_PENALTY = 45
STAR_PENALTY = 15
UNRATED_STARS = 4.0
LOAD_MINUTES_PER_POINT = 8

_STATUS_NAMES = {cp_model.OPTIMAL: "optimal", cp_model.FEASIBLE: "feasible"}


def bay_fits(job_bay_kind: str, bay_kind: str) -> bool:
    """A GENERAL job fits any bay; a specialised job needs its own bay kind (or a GENERAL bay)."""
    return job_bay_kind == "GENERAL" or bay_kind in (job_bay_kind, "GENERAL")


def _eligible_techs(job: JobSpec, techs: list[TechSpec]) -> list[TechSpec]:
    if job.locked:
        # Already under way or held: only its current technician, whatever the skill tags say. Being on leave now does not
        # make the held slot impossible (that would stop every new booking that day); it only keeps new work away from them.
        return [t for t in techs if t.tech_id == job.current_tech]
    return [t for t in techs if t.available and job.skill in t.skills]


def _eligible_bays(job: JobSpec, bays: list[BaySpec]) -> list[BaySpec]:
    if job.locked:
        return [b for b in bays if b.bay_id == job.current_bay]
    return [b for b in bays if b.available and bay_fits(job.bay_kind, b.kind)]


def _preference_cost(job: JobSpec, tech: TechSpec, booked_min: int) -> int:
    """How many minutes of extra waiting it would be worth to avoid this technician. 0 is the best possible."""
    language = LANGUAGE_PENALTY if job.language and job.language not in tech.languages else 0
    stars = tech.rating if tech.rating is not None else UNRATED_STARS
    return language + round(STAR_PENALTY * (5 - stars)) + booked_min // LOAD_MINUTES_PER_POINT


def solve(
    jobs: list[JobSpec],
    techs: list[TechSpec],
    bays: list[BaySpec],
    time_limit_sec: float = 5.0,
    horizon: int = DAY_MINUTES,
) -> ScheduleResult:
    """Assign every job a technician, bay and start time with OR-Tools CP-SAT."""
    model = cp_model.CpModel()
    start: dict[str, cp_model.IntVar] = {}
    tech_choice: dict[tuple[str, str], cp_model.IntVar] = {}
    bay_choice: dict[tuple[str, str], cp_model.IntVar] = {}
    tech_intervals: dict[str, list] = {t.tech_id: [] for t in techs}
    bay_intervals: dict[str, list] = {b.bay_id: [] for b in bays}
    tardiness_terms, churn_terms, preference_terms = [], [], []
    booked: dict[str, int] = {}  # minutes each technician already has
    for job in jobs:
        if job.current_tech:
            booked[job.current_tech] = booked.get(job.current_tech, 0) + job.duration

    for job in jobs:
        lo = job.current_start if job.locked and job.current_start is not None else job.ready_min
        hi = lo if job.locked and job.current_start is not None else horizon - job.duration
        if hi < lo:
            return ScheduleResult("infeasible", reason=f"{job.job_id}: no time left in the day")

        s = model.NewIntVar(lo, hi, f"s_{job.job_id}")
        e = model.NewIntVar(lo + job.duration, horizon, f"e_{job.job_id}")
        model.Add(e == s + job.duration)
        start[job.job_id] = s

        allowed_techs = _eligible_techs(job, techs)
        allowed_bays = _eligible_bays(job, bays)
        if not allowed_techs:
            return ScheduleResult("infeasible", reason=f"{job.job_id}: no available technician with skill {job.skill}")
        if not allowed_bays:
            return ScheduleResult("infeasible", reason=f"{job.job_id}: no available {job.bay_kind} bay")

        tech_vars = []
        for tech in allowed_techs:
            chosen = model.NewBoolVar(f"x_{job.job_id}_{tech.tech_id}")
            tech_choice[(job.job_id, tech.tech_id)] = chosen
            tech_vars.append(chosen)
            tech_intervals[tech.tech_id].append(
                model.NewOptionalIntervalVar(s, job.duration, e, chosen, f"ti_{job.job_id}_{tech.tech_id}"))
            # A shift window only constrains the job if this technician is picked.
            model.Add(s >= tech.shift_start).OnlyEnforceIf(chosen)
            model.Add(e <= tech.shift_end).OnlyEnforceIf(chosen)
        model.AddExactlyOne(tech_vars)
        if not job.locked and job.current_tech not in {t.tech_id for t in allowed_techs}:
            preference_terms.extend(
                _preference_cost(job, tech, booked.get(tech.tech_id, 0)) * tech_choice[(job.job_id, tech.tech_id)]
                for tech in allowed_techs)

        bay_vars = []
        for bay in allowed_bays:
            chosen = model.NewBoolVar(f"y_{job.job_id}_{bay.bay_id}")
            bay_choice[(job.job_id, bay.bay_id)] = chosen
            bay_vars.append(chosen)
            bay_intervals[bay.bay_id].append(
                model.NewOptionalIntervalVar(s, job.duration, e, chosen, f"bi_{job.job_id}_{bay.bay_id}"))
        model.AddExactlyOne(bay_vars)

        if job.promised_end_min is not None:
            tardy = model.NewIntVar(0, horizon, f"tardy_{job.job_id}")
            model.AddMaxEquality(tardy, [e - job.promised_end_min, 0])
            tardiness_terms.append(job.weight * tardy)

        if not job.locked:
            churn_terms.append(_churn(model, job.current_tech, job.job_id, tech_choice))
            churn_terms.append(_churn(model, job.current_bay, job.job_id, bay_choice))

    for intervals in (*tech_intervals.values(), *bay_intervals.values()):
        if len(intervals) > 1:
            model.AddNoOverlap(intervals)

    model.Minimize(
        TARDY_WEIGHT * sum(tardiness_terms)
        + CHURN_WEIGHT * sum(churn_terms)
        + START_WEIGHT * sum(start.values())
        + sum(preference_terms)
    )

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    solver.parameters.num_workers = 4
    status = _STATUS_NAMES.get(solver.Solve(model), "infeasible")
    wall_ms = int(solver.WallTime() * 1000)
    if status == "infeasible":
        return ScheduleResult("infeasible", wall_ms=wall_ms, reason="No schedule satisfies every constraint")

    result = ScheduleResult(status, objective=solver.ObjectiveValue(), wall_ms=wall_ms)
    for job in jobs:
        tech_id = next(t for (j, t), v in tech_choice.items() if j == job.job_id and solver.Value(v))
        bay_id = next(b for (j, b), v in bay_choice.items() if j == job.job_id and solver.Value(v))
        begin = solver.Value(start[job.job_id])
        result.assignments[job.job_id] = Assignment(job.job_id, tech_id, bay_id, begin, begin + job.duration)
    return result


def _churn(model: cp_model.CpModel, current: str | None, job_id: str, choices: dict) -> object:
    """1 if the job leaves its current resource (or the resource is no longer usable), else 0."""
    if current is None:
        return 0
    chosen_current = choices.get((job_id, current))
    if chosen_current is None:
        return 1  # current resource is unavailable, so a change is unavoidable
    return 1 - chosen_current
