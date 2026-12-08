"""Deterministic keyword classifier. It is the offline fallback AND an independent second opinion
next to the LLM, so the final confidence reflects agreement between two different methods."""
import re

from models.service_catalog import FAULT_CATALOG, UNKNOWN_FAULT

KEYWORD_DECAY = 0.55  # each extra matched keyword removes 45% of the remaining doubt


def normalise(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower()).strip()


def _pattern(keyword: str) -> re.Pattern:
    """A keyword must start a word ('brake' hits 'brakes'). A short one must be the whole word, so 'ac' is not found
    inside 'accelerate', which once turned an engine complaint into an AC repair."""
    end = r"\b" if len(keyword) <= 3 else ""
    return re.compile(r"\b" + re.escape(keyword) + end)


_PATTERNS = {f.fault: [_pattern(kw) for kw in f.keywords] for f in FAULT_CATALOG}


def keyword_matches(text: str) -> dict[str, int]:
    """Number of distinct catalogue keywords found per fault."""
    haystack = normalise(text)
    return {fault: sum(1 for p in patterns if p.search(haystack)) for fault, patterns in _PATTERNS.items()}


def classify(text: str) -> list[tuple[str, float]]:
    """Return (fault, probability) pairs, strongest first. The probability grows with the evidence."""
    matches = keyword_matches(text)
    strengths = {fault: 1 - KEYWORD_DECAY**count for fault, count in matches.items() if count}
    if not strengths:
        return [(UNKNOWN_FAULT, 0.3)]  # no evidence at all: low-confidence default, which triggers a follow-up
    total = sum(strengths.values())
    # Probability = how strong the best signal is, discounted when other faults also match.
    scored = {fault: strength * (strength / total) ** 0.5 for fault, strength in strengths.items()}
    return sorted(scored.items(), key=lambda item: item[1], reverse=True)
