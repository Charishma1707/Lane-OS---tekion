"""Null AI provider selected by `AI_PROVIDER=rules`: every call returns None so agents use their rules."""
from providers.ai_provider import AIProvider


class RulesProvider(AIProvider):
    """Used when no API key is set. It answers nothing, so agents use their deterministic rules."""

    name = "rules"

    @property
    def available(self) -> bool:
        return False

    def generate_json(self, system: str, user: str) -> dict | None:
        return None

    def describe_image(self, image: bytes, mime_type: str, prompt: str) -> str | None:
        return None
