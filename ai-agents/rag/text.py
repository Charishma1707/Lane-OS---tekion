"""Tiny text helpers shared by the embedder, keyword search and reranker.

`tokens()` lowercases, keeps letters and digits from any script (so Hindi and Marathi work), and applies
a very light stemmer so "brakes", "braking" and "brake" match each other.
"""
import re

WORD = re.compile(r"[\w]+", re.UNICODE)
STOP = {"the", "a", "an", "is", "are", "and", "or", "of", "to", "in", "on", "for", "my", "me", "i", "it", "do", "does",
        "when", "how", "what", "can", "with", "make", "makes", "this", "that", "at", "be", "was", "from"}
SUFFIXES = ("ing", "ed", "es", "s")


def stem(word: str) -> str:
    """Strip one common English suffix so word forms match each other."""
    for suffix in SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            return word[: -len(suffix)]
    return word


def tokens(text: str) -> list[str]:
    return [stem(w) for w in WORD.findall(text.lower()) if w not in STOP and len(w) > 1]
