"""Router Agent: decides where a chat message belongs, and nothing else.

The model chooses when it can; keyword rules choose when it cannot, so the chat works without a key.
"""
import re

from prompts import load_prompt
from providers.ai_provider import AIProvider
from tools.off_topic import is_off_topic

# OTHER: not about the car (an insult, a greeting, a joke). It gets a polite reply and is never searched or diagnosed.
INTENTS = ("QUESTION", "COMPLAINT", "BOOKING", "STATUS", "OTHER")

_STATUS = re.compile(
    r"\bstatus\b|\bwhere('s| is) my\b|\bis my (car|vehicle|bike)\b.*\b(ready|done|finished)\b"
    r"|\bwhen (will|is) my (car|vehicle|appointment|booking|visit)\b|\bany (update|news) on my\b"
)
_BOOKING = re.compile(
    r"\b(re-?schedule|postpone)\b|\b(book|cancel|change|move)\b.*\b(appointment|booking|visit|slot|service)\b"
)
_OWN_CAR = re.compile(r"\b(my|our|the)\b|\bthere('s| is| are)\b|\bi (hear|have|smell|see|feel|noticed)\b")
_SYMPTOM = re.compile(
    r"nois|squeal|grind|rattl|vibrat|shak|leak|smok|smell|warning|problem|issue|broken|damag|dent|scratch|crack|puncture"
    r"|overheat|stall|jerk|not (working|cooling|starting)|won'?t|doesn'?t|isn'?t|stopped working|hit"
)
_ASKS_ABOUT = re.compile(r"^(what|how|which|can|does|do|is|are|should)\b(?!.*\bmy\b)")


def asks_for_information(message: str) -> bool:
    """A general question to the service centre ("What are your opening hours?"), not a report about the customer's car."""
    return by_rules(message) == "QUESTION" and bool(_ASKS_ABOUT.search(message.strip().lower()))


def by_rules(message: str) -> str:
    """Offline intent rules: STATUS, BOOKING, COMPLAINT, OTHER or QUESTION."""
    text = message.strip().lower()
    if _STATUS.search(text):
        return "STATUS"
    if _BOOKING.search(text):
        return "BOOKING"
    if not _ASKS_ABOUT.search(text) and _OWN_CAR.search(text) and _SYMPTOM.search(text):
        return "COMPLAINT"
    if is_off_topic(text):
        return "OTHER"
    return "QUESTION"


class RouterAgent:
    """Decides which part of the app should handle an assistant message."""

    def __init__(self, provider: AIProvider):
        self.provider = provider

    def detect(self, message: str) -> str:
        """`message` is English; the assistant translates before routing."""
        reply = self.provider.generate_json(load_prompt("router"), message)
        intent = str((reply or {}).get("intent", "")).upper()
        return intent if intent in INTENTS else by_rules(message)
