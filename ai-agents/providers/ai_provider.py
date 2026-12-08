"""Provider-neutral AI interface.

Agents depend ONLY on `AIProvider`. To add another provider, implement the two methods
below, register the class in `providers/registry.py`, and set AI_PROVIDER. No agent code changes.

Every method returns None when the provider cannot answer (no key, quota, bad JSON). Agents then fall
back to deterministic rules, so the demo keeps working without an API key.
"""
from abc import ABC, abstractmethod


class AIProvider(ABC):
    """Interface every language-model provider implements; `available` is False when it cannot answer."""
    name: str = "base"

    @property
    def available(self) -> bool:
        return True

    @abstractmethod
    def generate_json(self, system: str, user: str) -> dict | None:
        """Return a parsed JSON object for the prompt, or None on failure."""

    @abstractmethod
    def describe_image(self, image: bytes, mime_type: str, prompt: str) -> str | None:
        """Return a short text answer about an image, or None on failure."""
