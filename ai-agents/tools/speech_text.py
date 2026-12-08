"""Tidy an answer so it sounds natural when read aloud.

What it does   Takes text written for the screen and returns text written for the ear: no markdown, list marks, links or
               citation numbers; every line ends like a sentence so the voice pauses; spaces after full stops; and, in
               English, rupee amounts, kilometres and percentages spelled the way a person would say them.
Who calls it   providers/voice.py, just before any text-to-speech engine speaks.
Other languages only get the structural clean-up. Their words are never changed.
"""
import re

SENTENCE_END = r"[.!?।॥]"


def _english_words(text: str) -> str:
    text = re.sub(r"(?:₹|\bRs\.?|\bINR)\s?(\d[\d,]*(?:\.\d+)?)", r"\1 rupees", text)
    text = re.sub(r"(\d)\s?km\b", r"\1 kilometres", text, flags=re.IGNORECASE)
    text = re.sub(r"(\d)\s?%", r"\1 percent", text)
    return text.replace("&", " and ")


def readable(text: str) -> str:
    """Plain, well-spaced sentences: the part of the tidy-up that suits the screen and the ear alike."""
    text = re.sub(r"https?://\S+", "", text)  # a web address is not read out
    text = re.sub(r"\s*\[\d+\]", "", text)  # citation numbers
    text = re.sub(r"[`*_#>~]+", "", text)  # markdown
    lines = []
    for line in text.splitlines():
        line = re.sub(r"^\s*(?:[-•*]|\d+[.)])\s+", "", line).strip(" |")  # list marks, table edges
        if not line or set(line) <= set("|- "):
            continue
        line = re.sub(r"\s*\|\s*", ", ", line)
        lines.append(line if re.search(SENTENCE_END + r"[\"')]*$", line) else line + ".")
    text = " ".join(lines)
    text = re.sub(rf"({SENTENCE_END})[.!?]+", r"\1", text)  # "?." and "!!" become one mark
    text = re.sub(r"(?<=[a-z0-9][.!?])(?=[A-Z])", " ", text)  # "done.Next" -> "done. Next"
    text = re.sub(r"\s+([,.!?;:])", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def prepare_for_speech(text: str, language: str = "en") -> str:
    """`readable` text, with English amounts and units said the way a person says them."""
    spoken = readable(text)
    if language.split("-")[0].lower() == "en":
        spoken = re.sub(r"\s+", " ", _english_words(spoken)).strip()
    return spoken
