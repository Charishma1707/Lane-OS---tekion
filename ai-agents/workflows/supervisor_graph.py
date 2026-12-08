"""The Supervisor workflow as a LangGraph state machine.

    route -> twin_read -> planning -> [inventory] -> scheduling -> (ok) twin_update -> gate -> customer -> analytics
                                                    -> (no plan) gate ---------------------> analytics

Order of work: detect, orchestrate, read twin, source parts, OR-Tools replan, confidence gate,
(auto replan | advisor approval), notify.
"""
import time

from langgraph.graph import END, StateGraph

from models.workflow import BookingRequest, DisruptionRequest, WorkflowResponse
from utils.config import Settings, get_settings
from workflows.nodes import WorkflowNodes
from workflows.state import WorkflowState
from workflows.trace import traced

INVENTORY_EVENTS = {"PARTS_DELAY", "WALK_IN"}


def _needs_inventory(state: WorkflowState) -> str:
    event = state.get("event")
    if state["trigger"] == "BOOKING" or (event and event.type in INVENTORY_EVENTS):
        return "inventory"
    return "scheduling"


def _plan_found(state: WorkflowState) -> str:
    outcome = state.get("outcome")
    return "twin_update" if outcome and outcome.ok else "gate"


def _after_gate(state: WorkflowState) -> str:
    outcome = state.get("outcome")
    return "customer" if outcome and outcome.ok else "analytics"


def build_graph(settings: Settings | None = None):
    """Wire the supervisor's agent nodes into a LangGraph graph."""
    nodes = WorkflowNodes(settings or get_settings())
    graph = StateGraph(WorkflowState)
    graph.add_node("route", traced("route", nodes.route))
    graph.add_node("twin_read", traced("twin_read", nodes.twin_read))
    graph.add_node("planning", traced("planning", nodes.planning_node))
    graph.add_node("inventory", traced("inventory", nodes.inventory_node))
    graph.add_node("scheduling", traced("scheduling", nodes.scheduling_node))
    graph.add_node("twin_update", traced("twin_update", nodes.twin_update))
    graph.add_node("gate", traced("gate", nodes.gate))
    graph.add_node("customer", traced("customer", nodes.customer_node))
    graph.add_node("analytics", traced("analytics", nodes.analytics_node))

    graph.set_entry_point("route")
    graph.add_edge("route", "twin_read")
    graph.add_edge("twin_read", "planning")
    graph.add_conditional_edges("planning", _needs_inventory, {"inventory": "inventory", "scheduling": "scheduling"})
    graph.add_edge("inventory", "scheduling")
    graph.add_conditional_edges("scheduling", _plan_found, {"twin_update": "twin_update", "gate": "gate"})
    graph.add_edge("twin_update", "gate")
    graph.add_conditional_edges("gate", _after_gate, {"customer": "customer", "analytics": "analytics"})
    graph.add_edge("customer", "analytics")
    graph.add_edge("analytics", END)
    return graph.compile()


class SupervisorWorkflow:
    """Facade used by the API: build the initial state, run the graph, shape the response."""

    def __init__(self, settings: Settings | None = None):
        self._graph = build_graph(settings)

    def run_disruption(self, request: DisruptionRequest) -> WorkflowResponse:
        """Re-plan after a disruption event (parts delay, no-show, walk-in, technician unavailable)."""
        return self._run({
            "trigger": "DISRUPTION", "event": request.event, "new_job": request.event.newJob,
            "snapshot": request.snapshot, "customer": request.customer,
        })

    def run_booking(self, request: BookingRequest) -> WorkflowResponse:
        """Plan a new booking into the day."""
        return self._run({
            "trigger": "BOOKING", "event": None, "new_job": request.job, "preferred_start": request.preferredStartMin,
            "snapshot": request.snapshot, "customer": request.customer,
        })

    def _run(self, initial: dict) -> WorkflowResponse:
        started = time.perf_counter()
        trigger = initial["trigger"]
        try:
            final = self._graph.invoke({**initial, "steps": []})
        except Exception as exc:  # surface as a FAILED run so the dealer monitor shows it
            return WorkflowResponse(trigger=trigger, status="FAILED", error=f"{type(exc).__name__}: {exc}",
                                    totalMs=int((time.perf_counter() - started) * 1000))
        decision = final["decision"]
        return WorkflowResponse(
            trigger=trigger, status="AWAITING_APPROVAL" if decision.requiresApproval else "COMPLETED",
            decision=decision, steps=final["steps"], totalMs=int((time.perf_counter() - started) * 1000),
        )
