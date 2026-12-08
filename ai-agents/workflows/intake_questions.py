"""Which question the problem chat asks next, and when it has asked enough.

The model may phrase its own question; these rules decide whether that question is allowed, and supply a fixed one
about the likely problem when it is not (or when no model is available). Every question is about the problem the
customer described, never about other parts of the car.
"""
import re
from collections.abc import Callable

from agents.interview_agent import PHOTO_HELPS, SLOT_QUESTIONS
from models.intake import IntakeRequest
from models.service_catalog import INTERVIEW_QUESTIONS

# The whole set of questions for the likely problem is asked before the chat finishes, however sure the diagnosis
# already is: the service team reads the customer's answers, and a clear first guess can still be wrong. After a
# collision the script is shorter: one safety question and a request for photos.
SURE_ENOUGH = 0.8  # diagnosis confidence at which the chat may stop early once the whole set has been asked
MIN_QUESTIONS = 3
MIN_QUESTIONS_ACCIDENT = 1
MAX_QUESTIONS = 6  # never an endless quiz
MAX_PHOTO_REQUESTS = 2

ACCIDENT_SAFETY_QUESTION = "Is anyone hurt, and is the car safe to drive?"
ACCIDENT_PHOTO_REQUEST = "Please send photos of the damage."
GENERAL_QUESTION = "Can you tell me anything else you have noticed about this problem?"
PHOTO_QUESTION = "Could you send a clear photo of the affected part?"
# For a service an admin added, which has no questions of its own: still about this problem, never about other parts.
GENERIC_QUESTIONS = tuple((slot, slot, SLOT_QUESTIONS[slot]) for slot in ("where", "frequency", "warningLights"))

Translate = Callable[[str, str], str]  # (English text, language) -> text in that language
Step = tuple[str, str | None, dict]  # (action, reply, facts)


def same(text: str) -> str:
    """Text reduced to lower-case words, so a question is recognised however it was punctuated."""
    return re.sub(r"\W+", " ", text.lower()).strip()


def asked_count(request: IntakeRequest) -> int:
    return sum(1 for m in request.messages if m.sender == "ASSISTANT" and m.kind in ("QUESTION", "PHOTO_REQUEST"))


def photo_requests(request: IntakeRequest) -> int:
    return sum(1 for m in request.messages if m.sender == "ASSISTANT" and m.kind == "PHOTO_REQUEST")


def open_question(request: IntakeRequest):
    """The assistant's last question, if the customer has not answered it with anything useful yet."""
    last = next((m for m in reversed(request.messages[:-1]) if m.sender == "ASSISTANT"), None)
    return last if last and last.kind in ("QUESTION", "PHOTO_REQUEST") else None


def minimum_questions(state: dict) -> int:
    """The full set for a problem; the shorter script after a collision."""
    return MIN_QUESTIONS_ACCIDENT if state["category"] == "ACCIDENT" else MIN_QUESTIONS


def rules_step(state: dict, facts: dict, asked: int, minimum: int, translate: Translate) -> Step:
    """The next step when no model is available: the accident script, or the questions for the likely problem."""
    request: IntakeRequest = state["request"]
    language = request.language
    if state["category"] == "ACCIDENT":
        if asked == 0:
            return "ASK", translate(ACCIDENT_SAFETY_QUESTION, language), facts
        if not photo_requests(request) and not request.newImages and not request.photoNotes:
            return "ASK_PHOTO", translate(ACCIDENT_PHOTO_REQUEST, language), facts
        return "FINISH", None, facts

    diagnosis = state.get("diagnosis")
    sure = bool(diagnosis) and diagnosis.confidence >= SURE_ENOUGH
    known = all(facts.get(slot) for slot in ("symptom", "onset", "frequency", "warningLights"))
    if asked >= minimum and (sure or known):
        return "FINISH", None, facts
    return backup_question(state, facts, translate)


def backup_question(state: dict, facts: dict, translate: Translate) -> Step:
    """The next fixed question about the likely problem that has not been asked and whose answer is not known yet.

    Used without a model, and when the model's own step is not allowed (finishing too early, repeating itself).
    Which questions were used is kept in facts["_asked"], so none is asked twice.
    """
    request: IntakeRequest = state["request"]
    used = [str(k) for k in facts.get("_asked", [])]
    earlier = {same(m.text) for m in request.messages if m.sender == "ASSISTANT"}
    diagnosis = state.get("diagnosis")
    fault = diagnosis.fault if diagnosis else None
    onset = ("onset", "onset", SLOT_QUESTIONS["onset"])  # useful for every problem: how long and getting worse
    choices: list[tuple[str, str | None, str]] = []
    if state["category"] == "ACCIDENT":
        choices.append(("accident", None, ACCIDENT_SAFETY_QUESTION))
    listed = INTERVIEW_QUESTIONS.get(fault or "")
    if listed:
        choices += [listed[0], onset, *listed[1:]]
    else:
        profile = state.get("profile")
        if profile and profile.follow_up_question:
            choices.append(("fault", None, profile.follow_up_question))
        choices += [onset, *GENERIC_QUESTIONS]
    has_photo = request.newImages or request.photoNotes
    if fault in PHOTO_HELPS and not has_photo and photo_requests(request) < MAX_PHOTO_REQUESTS:
        choices.insert(1, ("photo", None, PHOTO_QUESTION))
    choices.append(("anything", None, GENERAL_QUESTION))

    for key, slot, question in choices:
        if key in used or (slot and facts.get(slot)):
            continue
        text = translate(question, request.language)
        if same(text) in earlier or same(question) in earlier:
            continue
        facts["_asked"] = [*used, key]
        return ("ASK_PHOTO" if key == "photo" else "ASK"), text, facts
    return "FINISH", None, facts
