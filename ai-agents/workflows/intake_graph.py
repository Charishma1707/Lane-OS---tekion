"""The intake chat as a LangGraph state machine, run once for each customer message.

    look -> understand -> assess -> decide -> guard

look reads new photos, understand reads the conversation, assess works out the likely problem from the database
services, decide proposes the next step (ask, ask for a photo, or finish) and guard enforces the rules.
"""
import operator
from typing import Annotated, Any, TypedDict

from langgraph.graph import END, StateGraph

from models.intake import IntakeRequest, IntakeResult
from models.workflow import LogStep
from providers.ai_provider import AIProvider
from providers.sarvam_language import SarvamLanguage
from workflows.intake_nodes import IntakeNodes
from workflows.trace import RecordingProvider, traced


class IntakeState(TypedDict, total=False):
    """State passed between the problem-chat graph's nodes."""
    request: IntakeRequest
    photoSummary: str | None
    category: str
    facts: dict
    safetyWarning: str | None
    modelProbabilities: dict
    source: str
    diagnosis: Any
    needsInspection: bool
    profile: Any
    action: str | None
    reply: str | None
    modelDecided: bool
    rudeAnswer: bool  # a rude reply in the middle of a chat: answer politely and repeat the open question
    questionAnswer: str | None  # the help-guide answer to a general question (opening hours, prices, pickup)
    steps: Annotated[list[LogStep], operator.add]


ORDER = ("look", "understand", "assess", "decide", "guard")


def build_intake_graph(nodes: IntakeNodes, recorder: RecordingProvider | None = None):
    """Wire the problem-chat nodes into a LangGraph graph."""
    graph = StateGraph(IntakeState)
    for name in ORDER:
        graph.add_node(name, traced(name, getattr(nodes, name), recorder))
    graph.set_entry_point(ORDER[0])
    for before, after in zip(ORDER, ORDER[1:]):
        graph.add_edge(before, after)
    graph.add_edge(ORDER[-1], END)
    return graph.compile()


def run_intake(request: IntakeRequest, provider: AIProvider, threshold: float, language: SarvamLanguage,
               guides=None, answer=None) -> IntakeResult:
    """Run one problem-chat turn and return the reply, diagnosis and recorded steps."""
    recorder = RecordingProvider(provider)
    state = build_intake_graph(IntakeNodes(recorder, threshold, language, guides, answer), recorder).invoke({"request": request, "steps": []})
    return IntakeResult(
        category=state["category"], action=state["action"], reply=state["reply"], safetyWarning=state.get("safetyWarning"),
        photoSummary=state.get("photoSummary"), needsInspection=state["needsInspection"], diagnosis=state.get("diagnosis"),
        source=state["source"], steps=state["steps"],
    )
