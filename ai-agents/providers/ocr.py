"""OCR for uploaded service documents (job cards, invoices, warranty books).

PaddleOCR is the primary engine. It is heavy, so it is imported lazily and installed
separately (requirements-ocr.txt). If it is not installed, OCR_ENGINE=vision uses the AI provider's vision
model instead. The API reports which engine actually produced the text.
"""
import io
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass

from providers.ai_provider import AIProvider
from providers.registry import get_ai_provider
from utils.config import get_settings

log = logging.getLogger(__name__)


@dataclass
class OcrResult:
    """Extracted text and the engine that produced it."""
    text: str
    engine: str


class OcrEngine(ABC):
    """Interface for text extraction from an image."""

    @abstractmethod
    def extract(self, image: bytes, mime_type: str) -> OcrResult | None:
        """Return the extracted text, or None if the engine cannot run."""


class PaddleOcrEngine(OcrEngine):
    """Local PaddleOCR, loaded on first use; optional dependency."""

    def __init__(self) -> None:
        self._reader = None

    def _load(self):
        if self._reader is None:
            from paddleocr import PaddleOCR  # heavy import, deliberately lazy

            self._reader = PaddleOCR(use_angle_cls=True, lang="en")
        return self._reader

    def extract(self, image: bytes, mime_type: str) -> OcrResult | None:
        try:
            import numpy as np
            from PIL import Image

            array = np.array(Image.open(io.BytesIO(image)).convert("RGB"))
            pages = self._load().ocr(array)
            lines = [item[1][0] for page in (pages or []) for item in (page or [])]
            return OcrResult(text="\n".join(lines), engine="paddleocr")
        except Exception as exc:  # not installed, or model download failed
            log.warning("PaddleOCR unavailable: %s", type(exc).__name__)
            return None


class VisionOcrEngine(OcrEngine):
    """Fallback: ask the vision model to transcribe the text exactly."""

    PROMPT = "Transcribe all text in this service document exactly as written. Output plain text only."

    def __init__(self, provider: AIProvider):
        self._provider = provider

    def extract(self, image: bytes, mime_type: str) -> OcrResult | None:
        text = self._provider.describe_image(image, mime_type, self.PROMPT)
        return OcrResult(text=text.strip(), engine=f"vision:{self._provider.name}") if text else None


def extract_text(image: bytes, mime_type: str, engines: list[OcrEngine] | None = None) -> OcrResult | None:
    """Try engines in order of preference and return the first success."""
    if engines is None:
        vision = VisionOcrEngine(get_ai_provider())
        engines = [PaddleOcrEngine(), vision] if get_settings().ocr_engine == "paddle" else [vision]
    for engine in engines:
        result = engine.extract(image, mime_type)
        if result:
            return result
    return None
