"""Dependency providers for the API. Heavy objects are created once and reused."""
from functools import lru_cache
from pathlib import Path

from fastapi import Depends, Header, HTTPException

from agents.diagnosis_agent import DiagnosisAgent
from agents.router_agent import RouterAgent
from providers.gemini_voice import GeminiVoice
from providers.registry import get_ai_provider
from providers.sarvam_language import SarvamLanguage
from providers.voice import Voice
from rag.assistant import Assistant
from rag.service import RagService
from tools.component_model import ComponentModel
from utils.config import get_settings
from workflows.supervisor_graph import SupervisorWorkflow


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Optional shared secret between the Node backend and this service (set SERVICE_API_KEY to enable)."""
    expected = get_settings().service_api_key
    if expected and x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing x-api-key")


@lru_cache
def get_workflow() -> SupervisorWorkflow:
    return SupervisorWorkflow(get_settings())


def get_diagnosis_agent() -> DiagnosisAgent:
    settings = get_settings()
    return DiagnosisAgent(get_ai_provider(), settings.confidence_threshold)


@lru_cache
def get_rag_service() -> RagService:
    return RagService(get_settings(), get_ai_provider())


@lru_cache
def get_language() -> SarvamLanguage:
    return SarvamLanguage(get_settings())


@lru_cache
def get_gemini_voice() -> GeminiVoice:
    return GeminiVoice(get_settings())


def get_voice(language: SarvamLanguage = Depends(get_language), gemini: GeminiVoice = Depends(get_gemini_voice)) -> Voice:
    return Voice(language, gemini)


@lru_cache
def get_component_model() -> ComponentModel:
    default = Path(__file__).resolve().parents[2] / "aiml" / "complaint_model.joblib"
    return ComponentModel.load(get_settings().complaint_model_path or str(default))


@lru_cache
def get_assistant() -> Assistant:
    return Assistant(get_rag_service(), get_language(), RouterAgent(get_ai_provider()))
