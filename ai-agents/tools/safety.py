"""Red flags: words that mean the car may be unsafe to drive. Deterministic, so they work with or without a model.

Used by the assistant (the advice is said first, whatever the question) and by the problem chat (its safety
warning). The advice follows the warning-light guide in rag/knowledge/owner/warning-lights.md.
"""
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class RedFlag:
    """A danger the customer described and the advice to give for it."""
    name: str
    advice: str


_BRAKES = RedFlag("brakes", "Your brakes may not be safe. Please do not drive the car: stop safely and call the service "
                            "centre, and we will arrange help.")
_OIL = RedFlag("oil", "A red oil light means low oil pressure. Please stop safely as soon as you can and switch the engine "
                      "off: driving on can damage the engine within minutes.")
_HEAT = RedFlag("overheating", "An overheating engine needs to stop. Please pull over, switch the engine off and let it "
                               "cool. Do not open the radiator cap while it is hot.")
_FIRE = RedFlag("fire", "Smoke, fire or a fuel smell can be dangerous. Please stop, switch the engine off, get everyone "
                        "out and keep away from the car. Do not drive it: call the service centre.")
_STEERING = RedFlag("steering", "This may be unsafe. Please do not drive the car. Call the service centre, and we will "
                                "arrange help.")

# Most specific first: "smoke and the oil light" gets the fire advice.
_RULES: list[tuple[RedFlag, str]] = [
    (_FIRE, r"\bsmoke\b|\bsmoking\b|\bon fire\b|\bfire\b|\bflames?\b|burning smell|smells? (?:of )?burning"
            r"|(?:petrol|diesel|fuel) (?:is )?(?:leak|smell)"),
    (_BRAKES, r"no brakes?|brakes? (?:are |is )?(?:not working|failed|gone)|brake (?:failure|pedal goes to the floor)"
              r"|\bbrak\w*\b[^.!?]{0,60}\b(?:not|aren't|isn't|won't) stop(?:ping)?\b"
              # the dashboard brake light, not the rear brake lamps ("my brake light is not working" is a bulb)
              r"|red brake|brake warning|brake symbol|dashboard brake|brake (?:light|lamp) on the dash"
              r"|brake light (?:came|comes|is|stays|keeps|has come) (?:on|coming on)\b"),
    (_OIL, r"red oil|oil (?:can|pressure)(?: warning)? (?:light|symbol|lamp)|oil (?:warning )?(?:light|lamp)"
           r"|oil can (?:light|symbol)|low oil pressure|no oil pressure"),
    (_HEAT, r"overheat|over-heat|red thermometer|temperature (?:gauge|light|warning)[^.!?]{0,30}\b(?:red|high|rising|up)\b"
            r"|steam (?:from|coming)|coolant (?:is )?boiling"),
    (_STEERING, r"steering (?:is )?(?:locked|not responding|stuck|failed)"),
]
_COMPILED = [(flag, re.compile(pattern)) for flag, pattern in _RULES]
# "There is no smoke" or "not overheating" is not a red flag.
_NEGATED = re.compile(r"\b(?:no|not|without|never|isn't|is not|wasn't)\s+(?:\w+\s+){0,2}$")


def red_flag(text: str) -> RedFlag | None:
    """The first red flag in `text` that is not negated ("no smoke"), or None."""
    lower = text.lower()
    for flag, pattern in _COMPILED:
        for match in pattern.finditer(lower):
            # A pattern that itself starts with a negation ("no brakes") is the danger, not a denial of it.
            if match.group().startswith("no ") or not _NEGATED.search(lower[max(0, match.start() - 30):match.start()]):
                return flag
    return None
