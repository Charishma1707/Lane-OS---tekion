"""Loads the prompt texts in this folder by name (`load_prompt("diagnosis")` reads `diagnosis.txt`)."""
from pathlib import Path

_DIR = Path(__file__).parent


def load_prompt(name: str) -> str:
    """Prompts live in .txt files so non-engineers can tune them without touching Python."""
    return (_DIR / f"{name}.txt").read_text(encoding="utf-8")
