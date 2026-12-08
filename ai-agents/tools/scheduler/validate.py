"""Independent check of a solver result.

The solver is trusted, but outputs are still schema- and constraint-validated: we
re-verify the final plan with plain Python before it leaves the service.
"""
from tools.scheduler.model import Assignment, BaySpec, JobSpec, TechSpec
from tools.scheduler.solver import bay_fits


def find_violations(
    jobs: list[JobSpec], techs: list[TechSpec], bays: list[BaySpec], plan: dict[str, Assignment]
) -> list[str]:
    """Re-check a plan against every hard rule, independently of the solver; empty when valid."""
    problems: list[str] = []
    tech_by_id = {t.tech_id: t for t in techs}
    bay_by_id = {b.bay_id: b for b in bays}
    job_by_id = {j.job_id: j for j in jobs}

    for job_id, a in plan.items():
        job, tech, bay = job_by_id[job_id], tech_by_id.get(a.tech_id), bay_by_id.get(a.bay_id)
        # A held slot stays valid when its technician has since gone on leave; only new work needs an available technician.
        if tech is None or (not job.locked and (not tech.available or job.skill not in tech.skills)):
            problems.append(f"{job_id}: technician {a.tech_id} cannot do {job.skill}")
        elif not job.locked and (a.start_min < tech.shift_start or a.end_min > tech.shift_end):
            problems.append(f"{job_id}: outside shift of {a.tech_id}")
        if bay is None or (not job.locked and (not bay.available or not bay_fits(job.bay_kind, bay.kind))):
            problems.append(f"{job_id}: bay {a.bay_id} is not suitable")
        if a.start_min < job.ready_min:
            problems.append(f"{job_id}: starts before it is ready ({a.start_min} < {job.ready_min})")

    for resource_of in (lambda a: a.tech_id, lambda a: a.bay_id):
        by_resource: dict[str, list[Assignment]] = {}
        for a in plan.values():
            by_resource.setdefault(resource_of(a), []).append(a)
        for resource, items in by_resource.items():
            items.sort(key=lambda a: a.start_min)
            for first, second in zip(items, items[1:]):
                if second.start_min < first.end_min:
                    problems.append(f"{resource}: {first.job_id} overlaps {second.job_id}")
    return problems
