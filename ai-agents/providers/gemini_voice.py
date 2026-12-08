"""Spoken answers in a natural human voice, from Google's Gemini text-to-speech models.

What it does   `GeminiVoice.speak()` turns text into WAV audio in the voice named in GEMINI_TTS_VOICE (default Sulafat, a warm
               voice). Only the answer itself is sent: any instruction put in front of the text is read out loud by the model. It speaks
               every language the app supports; the model recognises the language from the text.
Who calls it   providers/voice.py, when Sarvam cannot speak (no credit, no key, or an outage).
Failure cases  No key, quota or network error: returns None so the browser's own voice is used instead.
"""
import base64
import logging
import re
import struct

import httpx

from providers.sarvam_language import Audio
from utils.config import Settings

log = logging.getLogger(__name__)
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _wav(pcm: bytes, rate: int = 24000) -> bytes:
    """Wrap raw 16-bit mono audio in a WAV header so every browser can play it."""
    header = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return header + b"data" + struct.pack("<I", len(pcm)) + pcm


class GeminiVoice:
    """Gemini text-to-speech, used when Sarvam cannot speak."""

    def __init__(self, settings: Settings, client: httpx.Client | None = None):
        self._settings = settings
        self._client = client or httpx.Client(timeout=40.0)

    def speak(self, text: str, language: str) -> Audio | None:
        """Return WAV audio for `text`, or None when no key is set or the call fails."""
        if not self._settings.gemini_api_key or not text.strip():
            return None
        body = {
            "contents": [{"parts": [{"text": text}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": self._settings.gemini_tts_voice}}},
            },
        }
        try:
            response = self._client.post(
                ENDPOINT.format(model=self._settings.gemini_tts_model),
                headers={"x-goog-api-key": self._settings.gemini_api_key, "Content-Type": "application/json"}, json=body)
            response.raise_for_status()
            part = response.json()["candidates"][0]["content"]["parts"][0]["inlineData"]
            audio = base64.b64decode(part["data"])
            if not part["mimeType"].startswith("audio/wav"):
                rate = re.search(r"rate=(\d+)", part["mimeType"])
                audio = _wav(audio, int(rate.group(1)) if rate else 24000)
            return Audio(base64=base64.b64encode(audio).decode(), mime_type="audio/wav", engine="gemini")
        except Exception as exc:
            log.warning("Gemini voice failed: %s", type(exc).__name__)
            return None
