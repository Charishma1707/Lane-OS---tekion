"""Gemini adapter (default model gemini-3.5-flash-lite, free tier through Google AI Studio).

The API key travels in the `x-goog-api-key` header, never in the URL, so it cannot leak into logs.
Free-tier quotas are per model, so when the main model is out of quota (429) or stays overloaded, the backup models
(GEMINI_FALLBACK_MODELS) are tried in order. A model out of quota is skipped for a while instead of being asked again.
"""
import base64
import json
import logging
import time

import httpx

from providers.ai_provider import AIProvider

log = logging.getLogger(__name__)
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
BUSY = {429, 500, 502, 503, 504}  # worth one more try; anything else would only fail again
QUOTA_COOLDOWN_S = 600  # a model that said "out of quota" is not asked again for this long
BUSY_COOLDOWN_S = 60  # a model that stayed overloaded after a retry is skipped for a minute, so the next call is quick


class GeminiProvider(AIProvider):
    """Google Gemini over REST, retried once after a short pause; returns None instead of raising."""
    name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-3.5-flash-lite", timeout: float = 25.0,
                 client: httpx.Client | None = None, retry_delay: float = 1.0, fallback_models: list[str] | None = None):
        self._key = api_key
        self._model = model
        self._models = [model, *[m for m in (fallback_models or []) if m and m != model]]
        self._resting: dict[str, float] = {}  # model -> time it may be asked again
        self._retry_delay = retry_delay
        self._client = client or httpx.Client(timeout=timeout)  # a client can be passed in (shared pool, custom timeouts)

    def _call(self, parts: list[dict], json_mode: bool) -> str | None:
        body: dict = {"contents": [{"role": "user", "parts": parts}]}
        if json_mode:
            body["generationConfig"] = {"responseMimeType": "application/json", "temperature": 0.2}
        now = time.monotonic()
        ready = [m for m in self._models if self._resting.get(m, 0) <= now] or self._models[:1]
        for model in ready:
            try:
                response = self._post(body, model)
                if response.status_code in BUSY and response.status_code != 429:  # out of quota will not clear in a second
                    time.sleep(self._retry_delay)
                    response = self._post(body, model)
                if response.status_code == 429:
                    self._resting[model] = time.monotonic() + QUOTA_COOLDOWN_S
                elif response.status_code in BUSY:
                    self._resting[model] = time.monotonic() + BUSY_COOLDOWN_S
                if response.status_code in BUSY and model != ready[-1]:
                    log.warning("Gemini model %s unavailable (%s); trying the next model", model, response.status_code)
                    continue
                response.raise_for_status()
                return response.json()["candidates"][0]["content"]["parts"][0]["text"]
            except httpx.TimeoutException:
                if model != ready[-1]:
                    log.warning("Gemini model %s timed out; trying the next model", model)
                    continue
                log.warning("Gemini call failed (timeout); falling back to rules")
                return None
            except Exception as exc:  # network, quota or malformed response: caller falls back to rules
                log.warning("Gemini call failed (%s); falling back to rules", type(exc).__name__)
                return None
        return None

    def _post(self, body: dict, model: str) -> httpx.Response:
        return self._client.post(
            ENDPOINT.format(model=model),
            headers={"x-goog-api-key": self._key, "Content-Type": "application/json"},
            json=body,
        )

    def generate_json(self, system: str, user: str) -> dict | None:
        """Ask for a JSON object; None when the call fails or the reply is not a JSON object."""
        text = self._call([{"text": f"{system}\n\n{user}"}], json_mode=True)
        if not text:
            return None
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError:
            return None
        return parsed if isinstance(parsed, dict) else None

    def describe_image(self, image: bytes, mime_type: str, prompt: str) -> str | None:
        parts = [{"text": prompt}, {"inline_data": {"mime_type": mime_type, "data": base64.b64encode(image).decode()}}]
        return self._call(parts, json_mode=False)
