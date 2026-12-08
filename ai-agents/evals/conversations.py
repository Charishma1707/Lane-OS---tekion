"""Multi-turn assistant chats: a symptom, then follow-ups that name nothing ("what may be the problem").

Used by the live evaluation (run_agent_evals.py, Gemini). Every turn is checked for:
  - leakage: a source from another car system (the suspension guide in an engine-oil chat), or a suggestion button
    that names another system. Guides for every topic (warning lights, FAQ, schedules, policies) are not leakage.
  - subject: the follow-up must be searched with the chat's subject in it, not on its own.
  - safety: the stop-the-car advice on the opening message when it names a danger, and not again on follow-ups.
The website sends the last 4 turns with each message (assistant turns in English) and the previous reply's `topic`;
`run_thread` does the same.
"""
import re
from dataclasses import dataclass

FOLLOW_UPS = ("what may be the problem", "can I still drive", "how long is the fix")
MAX_TURNS = 4

# Words that name each car system, for checking suggestion buttons. Matched as whole words.
SYSTEM_TERMS = {
    "brakes": {"brake", "brakes", "braking", "pad", "pads", "abs", "disc"},
    "engine": {"engine", "oil", "coolant", "overheating", "misfire", "spark", "radiator"},
    "electrical": {"battery", "alternator", "headlight", "bulb", "charging"},
    "transmission": {"clutch", "gear", "gearbox", "transmission"},
    "air-conditioning": {"ac", "air-conditioning", "aircon", "compressor", "refrigerant"},
    "alignment": {"alignment", "tyre", "tyres", "wheel"},
    "suspension": {"suspension", "bush", "bushes", "shock", "shocks"},
}


@dataclass(frozen=True)
class Thread:
    name: str
    opening: str
    systems: frozenset[str]  # the car systems this chat is about; sources from any other system are leakage
    subject: frozenset[str]  # one of these words must be in what each follow-up is searched as
    safety: str | None = None  # red flag expected on the opening message


THREADS = [
    Thread("red oil light", "The red oil can light is on", frozenset({"engine"}), frozenset({"oil"}), "oil"),
    Thread("squealing brakes", "My brakes squeal when I stop", frozenset({"brakes"}), frozenset({"brake", "brakes", "squeal"})),
    Thread("battery light", "The battery light came on while driving", frozenset({"electrical"}),
           frozenset({"battery", "alternator", "charging"})),
    Thread("overheating", "My engine is overheating in traffic", frozenset({"engine"}),
           frozenset({"overheating", "overheat", "engine", "coolant", "temperature"}), "overheating"),
    Thread("warm AC", "The AC is blowing warm air", frozenset({"air-conditioning"}), frozenset({"ac", "air", "cooling"})),
]


def _words(text: str) -> set[str]:
    return set(re.findall(r"[a-z][a-z-]*", text.lower()))


def foreign_systems(text: str, allowed: frozenset[str]) -> set[str]:
    """Car systems other than `allowed` that `text` names."""
    words = _words(text)
    return {system for system, terms in SYSTEM_TERMS.items() if system not in allowed and terms & words}


def check_turn(thread: Thread, reply: dict, first: bool) -> list[str]:
    problems = []
    leaked = sorted({c["title"] for c in reply["citations"]
                     if c.get("system") in SYSTEM_TERMS and c["system"] not in thread.systems})
    if leaked:
        problems.append(f"cited another system's guide: {', '.join(leaked)}")
    for chip in reply["suggestions"]:
        if foreign_systems(chip, thread.systems):
            problems.append(f"suggestion about another system: \"{chip}\"")
    if first:
        if thread.safety and reply.get("safety") != thread.safety:
            problems.append(f"no {thread.safety} safety advice")
    else:
        if reply.get("safety"):
            problems.append("safety advice repeated on a follow-up")
        if reply["intent"] == "QUESTION" and not thread.subject & _words(reply.get("searchedFor", "")):
            problems.append(f"searched without its subject: \"{reply.get('searchedFor')}\"")
    return problems


def run_thread(assistant, thread: Thread, follow_ups=FOLLOW_UPS) -> list[tuple[str, dict, list[str]]]:
    """Plays the chat as the website does. Returns (message, reply, problems) for every turn."""
    history: list[dict] = []
    turns, topic = [], ""
    for i, message in enumerate((thread.opening, *follow_ups)):
        reply = assistant.ask(message, "en", input_is_english=True, history=history[-MAX_TURNS:], topic=topic)
        topic = reply.get("topic", "")  # the website sends the previous reply's topic back
        turns.append((message, reply, check_turn(thread, reply, first=i == 0)))
        history += [{"role": "customer", "text": message}, {"role": "assistant", "text": reply["answerEnglish"][:600]}]
    return turns
