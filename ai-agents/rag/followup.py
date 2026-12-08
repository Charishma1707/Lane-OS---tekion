"""Turns a follow-up such as "what may be the problem" into a question that can be searched on its own.

Why: the knowledge search sees one message at a time. After "I see a red oil can light", the follow-up "what may be the
problem" has no subject, so it matched suspension and battery procedures and the answer listed their causes.

How: only when the new message names no part, light, symptom or topic and there is an earlier turn. The model rewrites it
using the conversation; if the model is unavailable or answers badly, the customer's last message that did name a subject
is put in front of it. A message that already names its subject is searched exactly as written.
"""
import logging
import re

from models.service_catalog import FAULT_CATALOG
from providers.ai_provider import AIProvider

log = logging.getLogger(__name__)
MAX_TURNS = 4  # the last two questions and answers are enough to know what "it" is
MAX_QUESTION_CHARS = 300

PROMPT = """You help a car service centre's assistant. Rewrite the customer's latest message as ONE standalone question in
English, adding only the subject it refers to from the conversation (the warning light, part, symptom or topic).
Keep the customer's meaning and wording as far as possible, and keep the symptom in the customer's own words
("engine overheating in traffic", not just "the engine"). Do not answer it, and do not add facts or causes.
If the latest message is already a complete question on its own, return it unchanged.
Reply as JSON: {"question": "<the standalone question>"}"""

# Words that name what a message is about. Generic words ("problem", "issue", "cause", "check") are deliberately not here.
_GENERIC = {"check", "start", "dead", "jump", "uneven", "dim", "annual", "shift", "shifting", "cold"}
_SUBJECTS = {kw for fault in FAULT_CATALOG for kw in fault.keywords if " " not in kw and len(kw) > 2} - _GENERIC | {
    "abs", "ac", "airbag", "alignment", "alternator", "battery", "bonnet", "brake", "brakes", "bulb", "bumper", "clutch",
    "coolant", "diesel", "dashboard", "engine", "exhaust", "filter", "fuel", "gear", "gearbox", "glow", "headlight", "horn",
    "insurance", "invoice", "lamp", "light", "lights", "oil", "petrol", "pickup", "radiator", "service", "smoke",
    "steering", "suspension", "temperature", "tyre", "tyres", "tire", "tires", "warranty", "wheel", "wheels", "wiper",
    "booking", "appointment", "hours", "open",
}  # not "cost", "price" or "safe": "how much does it cost?" and "is it safe to drive?" need the earlier turn


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9/]+", text.lower())


def has_subject(text: str) -> bool:
    return any(word in _SUBJECTS or word.rstrip("s") in _SUBJECTS for word in _words(text))


def current_topic(question: str, history: list[dict], topic: str = "") -> str:
    """The chat's subject in the customer's own words: this message if it names one, else the latest customer turn
    that did, else the topic the website sent back from the previous reply. A new subject replaces the old one."""
    if has_subject(question):
        return question.strip()[:MAX_QUESTION_CHARS]
    earlier = next((t["text"] for t in reversed(history) if t.get("role") == "customer" and has_subject(t.get("text", ""))), "")
    return (earlier or topic).strip()[:MAX_QUESTION_CHARS]


def standalone(question: str, history: list[dict], provider: AIProvider | None, topic: str = "") -> str:
    """`history` is the earlier turns, oldest first: {"role": "customer" | "assistant", "text": English text}.
    `topic` is the subject pinned by the previous reply: after three follow-ups ("what may be the problem", "can I
    still drive", "how long is the fix") the message that named it has left the recent turns."""
    turns = [t for t in history if t.get("text", "").strip()][-MAX_TURNS:]
    if has_subject(question) or not (turns or topic):
        return question
    rewritten = _by_model(question, turns, provider, topic)
    if rewritten:
        return rewritten
    earlier = current_topic(question, turns, topic)
    # The question stays first, so "what ..." is still read as a general question, not as a report of a fault.
    return f"{question.strip().rstrip('?')}? (about: {earlier.rstrip('.?!')})" if earlier else question


def _by_model(question: str, turns: list[dict], provider: AIProvider | None, topic: str = "") -> str | None:
    if provider is None or not provider.available:
        return None
    conversation = "\n".join(f"{'Customer' if t['role'] == 'customer' else 'Assistant'}: {t['text'][:600]}" for t in turns)
    if topic and topic not in conversation:
        conversation = f"(Earlier in this chat the customer said: {topic})\n{conversation}"
    try:
        reply = provider.generate_json(PROMPT, f"Conversation:\n{conversation}\n\nLatest message: {question}")
    except Exception as exc:  # the rules below still give the search its subject
        log.warning("follow-up rewrite failed: %s", exc)
        return None
    text = str((reply or {}).get("question", "")).strip()
    # A rewrite that lost the subject, or grew into an answer, is worse than the plain rule.
    if not text or len(text) > MAX_QUESTION_CHARS or not has_subject(text):
        return None
    return text
