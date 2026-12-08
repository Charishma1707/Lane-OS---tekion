"""The assistant's voice: tidy the text, then speak it with the best engine that is working.

Order   Sarvam first (made for Indian languages); Gemini when Sarvam cannot speak. If neither can, the caller gets None
        and the browser reads the answer with the device's own voice.
"""
from providers.sarvam_language import Audio, _trim
from tools.speech_text import prepare_for_speech


class Voice:
    """Spoken answers: tidies the text for speech, then tries Sarvam and Gemini in turn."""

    def __init__(self, sarvam, gemini):
        self._engines = (sarvam, gemini)

    def speak(self, text: str, language: str) -> Audio | None:
        spoken = _trim(prepare_for_speech(text, language))
        if not spoken:
            return None
        for engine in self._engines:
            audio = engine.speak(spoken, language)
            if audio:
                return audio
        return None
