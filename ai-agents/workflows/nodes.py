"""LangGraph node functions. Each node does one job, delegates to one agent and appends one log step.

Nodes return only the state keys they change; LangGraph merges them (and concatenates `steps`).
"""
from agents.analytics_agent import AnalyticsAgent
from agents.base import StepTimer
from agents.customer_agent import CustomerExperienceAgent
from agents.digital_twin_agent import DigitalTwinAgent
from agents.inventory_agent import InventoryAgent
from agents.planning_agent import PlanningAgent
from agents.scheduling_agent import SchedulingAgent
from agents.supervisor_agent import SupervisorAgent
from models.twin import JobState, TwinSnapshot
from models.workflow import Decision
from utils.clock import fmt_minute
from utils.config import Settings
from workflows.state import WorkflowState

MAX_EXPLANATION_LINES = 8
# Event types whose resource plan must not disturb anyone else's confirmed jobs.
NON_DISRUPTIVE = {"WALK_IN"}


class WorkflowNodes:
    """The nodes of the booking and reschedule graph, one method per agent step."""

    def __init__(self, settings: Settings):
        self.twin = DigitalTwinAgent()
        self.inventory = InventoryAgent()
        self.planning = PlanningAgent()
        self.scheduler = SchedulingAgent(settings.solver_time_limit_seconds)
        self.customer = CustomerExperienceAgent()
        self.analytics = AnalyticsAgent()
        self.supervisor = SupervisorAgent(settings.confidence_threshold, settings.spend_approval_limit_inr)

    # ---- helpers ---------------------------------------------------------------------------------

    @staticmethod
    def _event_type(state: WorkflowState) -> str | None:
        event = state.get("event")
        return event.type if event else None

    @staticmethod
    def _focus_job(state: WorkflowState) -> JobState | None:
        focus = state.get("focus_job_id")
        if state.get("new_job") and state["new_job"].appointmentId == focus:
            return state["new_job"]
        return next((j for j in state["snapshot"].jobs if j.appointmentId == focus), None)

    # ---- nodes -----------------------------------------------------------------------------------

    def route(self, state: WorkflowState) -> dict:
        """Pick the job in focus and the agent path for this trigger."""
        timer = StepTimer("Supervisor", "route")
        event = state.get("event")
        snapshot: TwinSnapshot = state["snapshot"]
        new_job = state.get("new_job")
        focus = new_job.appointmentId if new_job else (event.appointmentId if event else None)

        if event and event.type == "NO_SHOW" and event.appointmentId:
            snapshot = snapshot.model_copy(deep=True)  # free the no-show's bay and technician in the working copy
            for job in snapshot.jobs:
                if job.appointmentId == event.appointmentId:
                    job.status = "CANCELLED"
            focus = None

        path = self.supervisor.route(state["trigger"], event.type if event else None)
        step = timer.finish(f"Planned agent path: {' -> '.join(path)}", output={"path": path, "focus": focus})
        return {"snapshot": snapshot, "focus_job_id": focus, "steps": [step], "ready_overrides": {}, "reasons": {}, "gate_reasons": []}

    def twin_read(self, state: WorkflowState) -> dict:
        timer = StepTimer("Digital Twin", "snapshot")
        summary = self.twin.summarize(state["snapshot"])
        text = (f"Lane state at {fmt_minute(summary['nowMin'])}: {summary['bays']['busy']}/{summary['bays']['total']} bays busy, "
                f"{summary['technicians']['available']} technicians available, {summary['activeJobs']} active jobs.")
        return {"steps": [timer.finish(text, output=summary)]}

    def planning_node(self, state: WorkflowState) -> dict:
        """Build the repair plan for the job in focus."""
        timer = StepTimer("Planning", "plan_repair")
        job = self._focus_job(state)
        if job is None:
            return {"steps": [timer.finish("No single job to plan; rescheduling the affected jobs together.")]}
        plan = self.planning.plan(job, state["snapshot"])
        stock = f"{len(plan.missing_parts)} part(s) need sourcing" if plan.missing_parts else "parts in stock"
        text = f"{job.label}: {plan.severity.lower()} severity (priority x{plan.priority_weight}), {plan.duration_min} min, {stock}."
        return {"steps": [timer.finish(text, output={"severity": plan.severity, "priorityWeight": plan.priority_weight,
                                                      "durationMin": plan.duration_min, "requiredParts": plan.required_parts,
                                                      "missingParts": plan.missing_parts})]}

    def inventory_node(self, state: WorkflowState) -> dict:
        """Find part sources for the missing parts and choose one."""
        timer = StepTimer("Inventory", "source_parts")
        job, snapshot, event = self._focus_job(state), state["snapshot"], state.get("event")
        part_id = (event.partId if event and event.partId else None) or (job.partIds[0] if job and job.partIds else None)
        part = next((p for p in snapshot.parts if p.partId == part_id), None) if part_id else None
        if job is None or part is None:
            return {"steps": [timer.finish("No parts needed for this job; sourcing skipped.")]}

        delayed = None
        if event and event.type == "PARTS_DELAY":
            original = job.partsReadyMin if job.partsReadyMin is not None else snapshot.nowMin
            delayed = self.inventory.delayed_original(part, 1, original + event.delayMinutes)
        options = self.inventory.find_options(part, 1, snapshot, delayed)
        chosen = self.inventory.choose(options)

        overrides, reasons = dict(state.get("ready_overrides", {})), dict(state.get("reasons", {}))
        if chosen and chosen.sourceKind != "OWN_STORE":
            overrides[job.appointmentId] = chosen.readyMin
            reasons[job.appointmentId] = f"Waits for {part.name} from {chosen.sourceName}, arriving {fmt_minute(chosen.readyMin)}."
        summary = (f"Checked {len(options)} sources for {part.name}; best is {chosen.sourceName} "
                   f"(ready {fmt_minute(chosen.readyMin)}, INR {chosen.unitPriceInr})." if chosen else f"No source found for {part.name}.")
        step = timer.finish(summary, input={"partId": part.partId, "delayMinutes": event.delayMinutes if event else None},
                            output={"options": [o.model_dump() for o in options[:5]]})
        return {"part": part, "part_options": options, "chosen_part": chosen, "ready_overrides": overrides, "reasons": reasons, "steps": [step]}

    def scheduling_node(self, state: WorkflowState) -> dict:
        """Solve the schedule with the current overrides and record the outcome."""
        timer = StepTimer("Scheduling", "solve")
        snapshot, event = state["snapshot"], state.get("event")
        event_type = self._event_type(state)
        unavailable = {event.technicianId} if event and event.type == "TECH_UNAVAILABLE" and event.technicianId else set()
        new_job = state.get("new_job")

        jobs, techs, bays = self.twin.to_scheduler_inputs(
            snapshot,
            focus_job_id=state.get("focus_job_id"),
            extra_jobs=[new_job] if new_job else None,
            ready_overrides=state.get("ready_overrides"),
            unavailable_techs=unavailable,
            include_pending=event_type in {"NO_SHOW", "TECH_UNAVAILABLE"},
            lock_everything_else=state["trigger"] == "BOOKING" or event_type in NON_DISRUPTIVE,
            earliest_for_new=state.get("preferred_start"),
        )
        # An in-progress job whose technician just left cannot be moved by a solver; a human must step in.
        stranded = [j for j in jobs if j.locked and j.current_tech in unavailable]
        jobs = [j for j in jobs if j not in stranded]
        gate_reasons = [f"Job {j.job_id[:8]} is in progress with the unavailable technician: advisor must reassign" for j in stranded]

        outcome = self.scheduler.plan(snapshot, jobs, techs, bays, state.get("focus_job_id"), state.get("reasons"), [new_job] if new_job else None)
        summary = (f"OR-Tools CP-SAT {outcome.info.status}: planned {outcome.info.jobsPlanned} jobs in {outcome.info.wallMs} ms, "
                   f"{len(outcome.changes)} changed." if outcome.ok else f"No valid plan: {'; '.join(outcome.violations)}")
        step = timer.finish(summary, input={"jobs": len(jobs), "technicians": len(techs), "bays": len(bays)},
                            output={"solver": outcome.info.model_dump(), "violations": outcome.violations})
        return {"outcome": outcome, "gate_reasons": gate_reasons, "steps": [step]}

    def twin_update(self, state: WorkflowState) -> dict:
        timer = StepTimer("Digital Twin", "apply_plan")
        outcome = state["outcome"]
        new_jobs = [state["new_job"]] if state.get("new_job") else None
        updated = self.twin.apply(state["snapshot"], outcome.result.assignments, new_jobs)
        step = timer.finish(f"Twin updated: {len(outcome.changes)} job(s) re-placed.", output={"twin": self.twin.summarize(updated)})
        return {"updated_snapshot": updated, "steps": [step]}

    def gate(self, state: WorkflowState) -> dict:
        """Decide whether the plan can be applied or needs a person's approval."""
        timer = StepTimer("Supervisor", "confidence_gate")
        outcome, chosen, part = state["outcome"], state.get("chosen_part"), state.get("part")
        extra = list(state.get("gate_reasons", []))
        if outcome.violations and outcome.result.status != "infeasible":
            extra.append("Plan failed the independent constraint check")
        job = self._focus_job(state)
        gate = self.supervisor.gate(state["trigger"], outcome.result, chosen, part, extra, job.diagnosisConfidence if job else None)

        focus = state.get("focus_job_id")
        primary = next((c for c in outcome.changes if c.appointmentId == focus), None)
        eta_delta = primary.after.endMin - primary.before.endMin if primary and primary.before else None
        decision = Decision(
            summary=self._summary(state, primary, eta_delta),
            primary=primary, changes=outcome.changes[:25], chosenPart=chosen, partOptions=state.get("part_options", [])[:8],
            solver=outcome.info, explanation=self._explanation(state, outcome),
            confidence=gate.confidence, requiresApproval=gate.requires_approval, approvalReasons=gate.reasons, etaDeltaMin=eta_delta,
        )
        verdict = "needs advisor approval" if gate.requires_approval else "auto-approved"
        step = timer.finish(f"Confidence {gate.confidence:.0%}: {verdict}.", output={"reasons": gate.reasons, "confidence": gate.confidence})
        return {"decision": decision, "steps": [step]}

    def customer_node(self, state: WorkflowState) -> dict:
        """Write the customer's message about the change."""
        timer = StepTimer("Customer Experience", "compose_message")
        decision, job = state["decision"], self._focus_job(state)
        if decision.primary is None or job is None:
            return {"steps": [timer.finish("No single customer affected; no message composed.")]}
        customer = state["customer"]
        kind = "BOOKING" if state["trigger"] == "BOOKING" else "REPLAN"
        decision.customerMessage = self.customer.compose(
            kind, customer.language, name=customer.name, service=job.label, vehicle=job.vehicleLabel or "your vehicle",
            eta_min=decision.primary.after.endMin, delta_min=decision.etaDeltaMin,
            reason=state.get("reasons", {}).get(job.appointmentId, ""),
        )
        held = "held until the advisor approves" if decision.requiresApproval else "ready to send"
        return {"decision": decision, "steps": [timer.finish(f"Composed {customer.language} message ({held}).", output={"title": decision.customerMessage.title})]}

    def analytics_node(self, state: WorkflowState) -> dict:
        """Summarise the run for the admin monitor."""
        timer = StepTimer("Analytics", "measure_run")
        decision = state["decision"]
        decision.analytics = self.analytics.summarize(decision, state.get("steps", []), self._event_type(state) or "BOOKING")
        return {"decision": decision, "steps": [timer.finish(f"Automated {len(decision.analytics['automatedSteps'])} manual steps; {decision.analytics['manualStepsRemaining']} left for a human.")]}

    # ---- text -----------------------------------------------------------------------------------------

    @staticmethod
    def _summary(state: WorkflowState, primary, eta_delta) -> str:
        job = WorkflowNodes._focus_job(state)
        if primary is None or job is None:
            return f"Replanned the lane after {WorkflowNodes._event_type(state) or 'update'}."
        names = {t.id: t.name for t in state["snapshot"].technicians}
        bays = {b.id: b.code for b in state["snapshot"].bays}
        delta = f" ({eta_delta:+d} min)" if eta_delta is not None else ""
        return (f"{job.label}: {names.get(primary.after.techId, '?')} in {bays.get(primary.after.bayId, '?')}, "
                f"ready {fmt_minute(primary.after.endMin)}{delta}.")

    @staticmethod
    def _explanation(state: WorkflowState, outcome) -> list[str]:
        lines = []
        chosen = state.get("chosen_part")
        if chosen:
            lines.append(f"Part source: {chosen.sourceName} ({chosen.sourceKind.replace('_', ' ').lower()}), ready {fmt_minute(chosen.readyMin)}. {chosen.note}.")
        lines += [c.explanation for c in outcome.changes[:MAX_EXPLANATION_LINES]]
        return lines
