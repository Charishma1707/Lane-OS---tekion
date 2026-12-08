"""Speech to text. Default engine: Sarvam AI (supports Indian languages and code-mixed speech).

REST call per Sarvam docs: POST https://api.sarvam.ai/speech-to-text with header `api-subscription-key`.
REST accepts clips up to about 30 seconds; longer audio needs Sarvam's batch API (documented limitation).
Backup: Gemini, used when Sarvam has no key, no credits or fails.
"""
import base64
import json
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx

from providers.gemini_provider import ENDPOINT
from utils.config import get_settings

log = logging.getLogger(__name__)
SARVAM_URL = "https://api.sarvam.ai/speech-to-text"


def _reason(exc: Exception) -> str:
    """The service's own explanation, which never contains our key."""
    response = getattr(exc, "response", None)
    return response.text[:300] if response is not None else ""


@dataclass
class Transcript:
    """Recognised text, its language code and the engine used."""
    text: str
    language: str  # BCP-47 style code such as hi-IN, or 'unknown'
    engine: str


class SpeechToText(ABC):
    """Interface for speech-to-text engines."""

    @abstractmethod
    def transcribe(self, audio: bytes, filename: str, content_type: str) -> Transcript | None:
        """Return the transcript, or None if the engine is unavailable or failed."""


class SarvamSTT(SpeechToText):
    """Sarvam speech-to-text (preferred for Indian languages)."""

    def __init__(self, api_key: str, model: str, mode: str, client: httpx.Client | None = None):
        self._key, self._model, self._mode = api_key, model, mode
        self._client = client or httpx.Client(timeout=60.0)

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> Transcript | None:
        try:
            response = self._client.post(
                SARVAM_URL,
                headers={"api-subscription-key": self._key},
                files={"file": (filename, audio, content_type.split(";")[0])},
                data={"model": self._model, "mode": self._mode},
            )
            response.raise_for_status()
            body = response.json()
            return Transcript(text=body.get("transcript", "").strip(), language=body.get("language_code") or "unknown", engine="sarvam")
        except Exception as exc:
            log.warning("Sarvam STT failed: %s %s", type(exc).__name__, _reason(exc))
            return None


class GeminiSTT(SpeechToText):
    """Gemini speech-to-text, the backup when Sarvam fails or has no credit."""
    PROMPT = ('Write what the person says in this recording, translated into English. Reply as JSON: '
              '{"text": "<English text>", "language": "<spoken language code such as hi-IN>"}. '
              'If nobody speaks, use an empty text. Never add anything that was not said.')

    def __init__(self, api_key: str, model: str, client: httpx.Client | None = None):
        self._key, self._model = api_key, model
        self._client = client or httpx.Client(timeout=45.0)

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> Transcript | None:
        mime = content_type.split(";")[0]  # browsers add ";codecs=opus"
        try:
            response = self._client.post(
                ENDPOINT.format(model=self._model),
                headers={"x-goog-api-key": self._key},
                json={"contents": [{"role": "user", "parts": [
                    {"text": self.PROMPT}, {"inline_data": {"mime_type": mime, "data": base64.b64encode(audio).decode()}}]}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0}},
            )
            response.raise_for_status()
            body = json.loads(response.json()["candidates"][0]["content"]["parts"][0]["text"])
            text = str(body.get("text") or "").strip()
            return Transcript(text=text, language=str(body.get("language") or "unknown"), engine="gemini") if text else None
        except Exception as exc:
            log.warning("Gemini speech-to-text failed: %s %s", type(exc).__name__, _reason(exc))
            return None


class BackupSTT(SpeechToText):
    """Tries each engine in turn until one answers."""

    def __init__(self, engines: list[SpeechToText]):
        self._engines = engines

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> Transcript | None:
        for engine in self._engines:
            result = engine.transcribe(audio, filename, content_type)
            if result is not None:
                return result
        return None


class UnavailableSTT(SpeechToText):
    """Used when no speech key is set; callers report 'voice not configured' to the user."""

    def transcribe(self, audio: bytes, filename: str, content_type: str) -> Transcript | None:
        return None


def get_stt() -> SpeechToText:
    """Every configured engine, Sarvam first; UnavailableSTT when no key is set."""
    settings = get_settings()
    engines: list[SpeechToText] = []
    if settings.sarvam_api_key:
        engines.append(SarvamSTT(settings.sarvam_api_key, settings.sarvam_stt_model, settings.sarvam_stt_mode))
    if settings.gemini_api_key:
        engines.append(GeminiSTT(settings.gemini_api_key, settings.gemini_model))
    return BackupSTT(engines) if engines else UnavailableSTT()
