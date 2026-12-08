"""Lightweight similar-repair retrieval.

This uses lexical (token Jaccard) similarity
over the repair history Node sends, so no embedding service is needed. The interface is the same, so
moving to embeddings only changes `similarity`.
"""
import re

from models.diagnosis import HistoricalRepair

_STOPWORDS = {"the", "a", "an", "is", "are", "my", "me", "i", "it", "of", "to", "and", "on", "in", "when", "for", "with", "at", "have", "has"}
TOP_K = 5
NEUTRAL_PRIOR = 0.7  # when there is no history we neither reward nor punish the diagnosis


def tokens(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z]{3,}", text.lower()) if w not in _STOPWORDS}


def similarity(a: str, b: str) -> float:
    ta, tb = tokens(a), tokens(b)
    return len(ta & tb) / len(ta | tb) if ta and tb else 0.0


def retrieval_agreement(complaint: str, predicted_fault: str, history: list[HistoricalRepair]) -> float:
    """Share of the most similar past repairs (similarity-weighted) that had the same fault."""
    scored = [(similarity(complaint, f"{h.fault} {h.summary}"), h.fault) for h in history]
    top = sorted((s for s in scored if s[0] > 0), reverse=True)[:TOP_K]
    if not top:
        return NEUTRAL_PRIOR
    total = sum(score for score, _ in top)
    agreeing = sum(score for score, fault in top if fault == predicted_fault)
    return round(agreeing / total, 3)
