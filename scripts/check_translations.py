"""Finds translated interface text written partly in the wrong alphabet (for example Urdu letters in Punjabi).

Run  python scripts/check_translations.py          lists the keys per language
     python scripts/check_translations.py --drop   also removes those keys, so translate_messages.py writes them again
"""
import json
import re
import sys
from pathlib import Path

MESSAGES = Path(__file__).resolve().parent.parent / "frontend" / "lib" / "i18n" / "messages"
# The Unicode block each language is written in. The danda (U+0964, U+0965) is shared by several of them.
BLOCKS = {
    "hi": (0x0900, 0x097F), "mr": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "pa": (0x0A00, 0x0A7F), "gu": (0x0A80, 0x0AFF),
    "or": (0x0B00, 0x0B7F), "ta": (0x0B80, 0x0BFF), "te": (0x0C00, 0x0C7F), "kn": (0x0C80, 0x0CFF), "ml": (0x0D00, 0x0D7F),
}
SHARED = {0x0964, 0x0965}
ALLOWED = {"LaneOS", "WebP", "km", "Google", "Gmail", "WhatsApp", "email", "Email", "Lane", "OS"}


def foreign(text: str, block: tuple[int, int]) -> str:
    """Letters from another Indian alphabet or from Arabic script, or a word that mixes English letters into the language's own."""
    low, high = block
    other = "".join(c for c in text if (0x0600 <= ord(c) <= 0x06FF or 0x0900 <= ord(c) <= 0x0DFF)
                    and not low <= ord(c) <= high and ord(c) not in SHARED)
    # a stray lowercase English fragment glued to the language's letters ("ਲoding"); acronyms (VIN, MB) and names are fine
    words = re.sub(r"\{[^}]*\}", " ", text).split()
    mixed = [w for w in words if any(low <= ord(c) <= high for c in w)
             and any(run not in ALLOWED and not run.isupper() for run in re.findall(r"[A-Za-z]+", w))]
    return other + " ".join(mixed)


def main() -> int:
    drop = "--drop" in sys.argv
    found = 0
    for lang, block in BLOCKS.items():
        path = MESSAGES / f"{lang}.json"
        messages = json.loads(path.read_text(encoding="utf-8"))
        wrong = {key: foreign(text, block) for key, text in messages.items() if foreign(text, block)}
        found += len(wrong)
        print(f"{lang}: {len(wrong)}", ", ".join(f"{k} ({v[:3]})" for k, v in list(wrong.items())[:5]))
        if drop and wrong:
            path.write_text(json.dumps({k: v for k, v in messages.items() if k not in wrong}, ensure_ascii=False, indent=1) + "\n",
                            encoding="utf-8")
    return 1 if found and not drop else 0


if __name__ == "__main__":
    sys.exit(main())
