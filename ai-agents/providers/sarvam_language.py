"""Sarvam text translation and text-to-speech (spoken answers), through the official `sarvamai` SDK.

What it does   `Translator.translate()` converts text between English, Hindi and Marathi.
               `Speaker.speak()` turns text into audio in one of those languages.
Input/Output   text + language code (en, hi, mr, bn, gu, kn, ml, or, pa, ta, te)  ->  translated text / base64 audio.
Who calls it   api/routes.py (/v1/speech/tts, /v1/assistant/ask).
Failure cases  No key, quota or network error: methods return None and the caller keeps the original text
               or skips audio, so the assistant still answers in text. The key is read from SARVAM_API_KEY only.
"""
import logging
import time
from dataclasses import dataclass

from utils.config import Settings

log = logging.getLogger(__name__)
# App language code -> Sarvam language tag. All 11 languages Sarvam supports for speech, translation and voices.
CODES = {"en": "en-IN", "hi": "hi-IN", "mr": "mr-IN", "bn": "bn-IN", "gu": "gu-IN", "kn": "kn-IN", "ml": "ml-IN",
         "or": "od-IN", "pa": "pa-IN", "ta": "ta-IN", "te": "te-IN"}
OUT_OF_CREDIT_PAUSE = 600  # seconds to leave Sarvam alone after it says there is no credit left
MAX_TTS_CHARS = 900  # keep spoken answers short; long text is trimmed at a sentence end


def normalise_language(value: str | None) -> str:
    """'hi-IN' -> 'hi'; anything unknown -> 'en'."""
    short = (value or "en").split("-")[0].lower()
    short = "or" if short == "od" else short  # Sarvam calls Odia "od"
    return short if short in CODES else "en"


@dataclass
class Audio:
    """Base64 audio with its MIME type and the engine that made it."""
    base64: str
    mime_type: str
    engine: str


class SarvamLanguage:
    """Translation and text-to-speech through Sarvam; speech pauses for a while after Sarvam reports no credit."""

    def __init__(self, settings: Settings, client=None):
        self._settings = settings
        self._client = client
        self._speech_paused_until = 0.0
        self._translate_paused_until = 0.0
        if client is None and settings.sarvam_api_key:
            from sarvamai import SarvamAI  # imported lazily so the service starts without the SDK installed

            self._client = SarvamAI(api_subscription_key=settings.sarvam_api_key)

    @property
    def available(self) -> bool:
        return self._client is not None

    def translate(self, text: str, source: str, target: str) -> str | None:
        """Translate between en/hi/mr. Returns the same text when no translation is needed, None on failure."""
        source, target = normalise_language(source), normalise_language(target)
        if not text.strip() or source == target:
            return text
        if not self._client or time.monotonic() < self._translate_paused_until:
            return None
        try:
            result = self._client.text.translate(
                input=text, source_language_code=CODES[source], target_language_code=CODES[target],
                model="sarvam-translate:v1", mode="formal")
            return result.translated_text
        except Exception as exc:
            if getattr(exc, "status_code", None) == 402:  # no credit: let the backup translate for a while
                self._translate_paused_until = time.monotonic() + OUT_OF_CREDIT_PAUSE
            log.warning("Sarvam translate failed: %s", type(exc).__name__)
            return None

    def speak(self, text: str, language: str) -> Audio | None:
        if not self._client or not text.strip() or time.monotonic() < self._speech_paused_until:
            return None
        try:
            result = self._client.text_to_speech.convert(
                text=_trim(text), language_code=CODES[normalise_language(language)],
                speaker=self._settings.sarvam_tts_speaker, model=self._settings.sarvam_tts_model)
            return Audio(base64=result.audios[0], mime_type="audio/wav", engine="sarvam")
        except Exception as exc:
            if getattr(exc, "status_code", None) == 402:  # no credit: do not ask again on every answer
                self._speech_paused_until = time.monotonic() + OUT_OF_CREDIT_PAUSE
            log.warning("Sarvam TTS failed: %s", type(exc).__name__)
            return None


def _trim(text: str) -> str:
    if len(text) <= MAX_TTS_CHARS:
        return text
    cut = text[:MAX_TTS_CHARS]
    end = max(cut.rfind("."), cut.rfind("।"), cut.rfind("?"))
    return cut[: end + 1] if end > 200 else cut
