"""Spots messages that are not about the car: insults and small talk.

Why this exists: without it, "you are stupid" was searched in the service guides (and answered "I could not find this"),
or, in the problem chat, turned into an inspection booking. These rules are the backup for when the model is not
available; they only ever look at the whole message, so a real problem that includes a rude word still gets help.
"""
import re

# The one reply for anything not about the car, in the assistant and in the problem chat alike.
POLITE_REPLY = ("I'm here to help with your vehicle and service-related questions. Please let me know what issue you're "
                "facing with your vehicle, and I'll be happy to assist.")

# Aimed at the assistant, not at the car: "this stupid AC is not cooling" is still a complaint.
_RUDE = re.compile(
    r"\bi hate you\b|\bshut up\b|\bstfu\b|\bf+u+c*k|\bidiot\b|\bmoron\b"
    r"|\byou(?:'re| are|r)?\s+(?:so |very |such an? |an? |the )?(?:stupid|dumb|useless|worst|rubbish|pathetic|idiot|bad)\b"
)
_SMALL_TALK = re.compile(
    r"(?:hi+|hello|hey|namaste|good (?:morning|afternoon|evening)|thanks?|thank you|thx|ok(?:ay)?|bye|cool|great|nice|sure)"
    r"(?:[\s,!.]+(?:there|you|so much|a lot|thanks|thank you|ok))*"
)


def _plain(text: str) -> str:
    return re.sub(r"[\s!.,?]+$", "", text.strip().lower())


def is_rude(text: str) -> bool:
    return bool(_RUDE.search(text.lower()))


def is_small_talk(text: str) -> bool:
    """Only a whole message counts: "hello, my brakes squeal" is a complaint."""
    return bool(_SMALL_TALK.fullmatch(_plain(text)))


def is_off_topic(text: str) -> bool:
    return is_rude(text) or is_small_talk(text)
