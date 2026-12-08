"""Chooses the AIProvider from configuration. Switching providers means changing AI_PROVIDER only."""
from collections.abc import Callable
from functools import lru_cache

from providers.ai_provider import AIProvider
from providers.gemini_provider import GeminiProvider
from providers.rules_provider import RulesProvider
from utils.config import get_settings


def _gemini() -> AIProvider:
    settings = get_settings()
    if not settings.gemini_api_key:
        return RulesProvider()
    return GeminiProvider(settings.gemini_api_key, settings.gemini_model, settings.ai_timeout_seconds,
                          fallback_models=[m.strip() for m in settings.gemini_fallback_models.split(",")])


# To add another provider, implement AIProvider and register its factory here.
PROVIDERS: dict[str, Callable[[], AIProvider]] = {
    "gemini": _gemini,
    "rules": RulesProvider,
}


@lru_cache
def get_ai_provider() -> AIProvider:
    """The provider named by AI_PROVIDER, created once per process."""
    name = get_settings().ai_provider.lower()
    if name not in PROVIDERS:
        raise ValueError(f"Unknown AI_PROVIDER '{name}'. Available: {', '.join(PROVIDERS)}")
    return PROVIDERS[name]()
