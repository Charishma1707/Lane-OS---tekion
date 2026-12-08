"""HTTP surface of the AI service. Routes stay thin: validate, call an agent/tool, return."""
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from agents.diagnosis_agent import DiagnosisAgent
from agents.document_checker import DocumentChecker
from agents.document_reader import DocumentReader
from agents.maintenance_writer import MaintenanceWriter
from api.deps import (
    get_assistant,
    get_component_model,
    get_diagnosis_agent,
    get_language,
    get_rag_service,
    get_voice,
    get_workflow,
    require_api_key,
)
from models.diagnosis import DiagnoseRequest, DiagnosisResult
from models.intake import IntakeRequest, IntakeResult
from models.maintenance import MaintenanceReview
from models.schedule_api import SolveAssignment, SolveRequest, SolveResponse
from models.workflow import BookingRequest, DisruptionRequest, WorkflowResponse
from providers.ocr import extract_text
from providers.registry import get_ai_provider
from providers.sarvam_language import SarvamLanguage
from providers.stt import UnavailableSTT, get_stt
from providers.voice import Voice
from rag.assistant import Assistant
from rag.service import RagService
from tools import confidence
from tools.component_model import ComponentModel
from tools.scheduler import solver, validate
from tools.scheduler.model import BaySpec, JobSpec, TechSpec
from utils.config import get_settings
from workflows.intake_graph import run_intake
from workflows.supervisor_graph import SupervisorWorkflow

MAX_UPLOAD_BYTES = 8 * 1024 * 1024

public = APIRouter()
protected = APIRouter(prefix="/v1", dependencies=[Depends(require_api_key)])


@public.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "laneos-ai"}


@protected.get("/status")
def status() -> dict:
    """What is configured right now: lets the UI say 'AI mode: rules' instead of failing mysteriously."""
    settings, provider = get_settings(), get_ai_provider()
    calibration = confidence.load_calibration()
    return {
        "aiProvider": provider.name, "llmAvailable": provider.available,
        "speechToText": not isinstance(get_stt(), UnavailableSTT), "ocrEngine": settings.ocr_engine,
        "confidenceThreshold": settings.confidence_threshold,
        "calibration": calibration.get("metrics") if calibration else None,
    }


@protected.post("/diagnose", response_model=DiagnosisResult)
def diagnose(request: DiagnoseRequest, agent: DiagnosisAgent = Depends(get_diagnosis_agent)) -> DiagnosisResult:
    return agent.run(request)


class ComponentAsk(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@protected.post("/components/classify")
def classify_component(body: ComponentAsk, model: ComponentModel = Depends(get_component_model)) -> dict:
    """A hint for the service team about which part a complaint mentions. English text only."""
    return model.classify(body.text)


@protected.post("/intake/turn", response_model=IntakeResult)
def intake_turn(request: IntakeRequest, language: SarvamLanguage = Depends(get_language)) -> IntakeResult:
    """One customer message in, the next step of the chat out. Stateless: the backend holds the conversation."""
    def guides(question: str) -> list[dict]:
        return [{"title": h["title"], "text": h["snippet"]} for h in get_rag_service().search(question, k=3)["hits"]]

    def answer(question: str, reply_language: str) -> str | None:
        return get_assistant().answer(question, reply_language)

    return run_intake(request, get_ai_provider(), get_settings().confidence_threshold, language, guides, answer)


@protected.post("/perception/transcribe")
async def transcribe(file: UploadFile = File(...)) -> dict:
    audio = await _read_limited(file)
    transcript = get_stt().transcribe(audio, file.filename or "audio.wav", file.content_type or "audio/wav")
    if transcript is None:
        raise HTTPException(status_code=503, detail="Voice input is not available right now. Please type your message instead.")
    return {"text": transcript.text, "language": transcript.language, "engine": transcript.engine}


@protected.post("/perception/ocr")
async def ocr(file: UploadFile = File(...)) -> dict:
    image = await _read_limited(file)
    result = extract_text(image, file.content_type or "image/jpeg")
    if result is None:
        raise HTTPException(status_code=503, detail="No OCR engine is available (install PaddleOCR or configure a vision provider)")
    return {"text": result.text, "engine": result.engine}


@protected.post("/perception/vehicle-document")
async def vehicle_document(file: UploadFile = File(...)) -> dict:
    """Read a registration certificate or invoice into fields for the customer to check. Nothing is stored."""
    image = await _read_limited(file)
    result = extract_text(image, file.content_type or "image/jpeg")
    if result is None:
        raise HTTPException(status_code=503, detail="The document could not be read right now")
    return {**DocumentReader(get_ai_provider()).read(result.text), "engine": result.engine}


@protected.post("/schedule/solve", response_model=SolveResponse)
def solve_schedule(request: SolveRequest) -> SolveResponse:
    jobs = [JobSpec(j.jobId, j.durationMin, j.skill, j.bayKind, j.readyMin, j.promisedEndMin, j.locked,
                    j.currentTech, j.currentBay, j.currentStart, j.weight) for j in request.jobs]
    techs = [TechSpec(t.techId, set(t.skills), t.shiftStartMin, t.shiftEndMin, t.available) for t in request.technicians]
    bays = [BaySpec(b.bayId, b.kind, b.available) for b in request.bays]
    result = solver.solve(jobs, techs, bays, time_limit_sec=request.timeLimitSec)
    return SolveResponse(
        status=result.status, objective=result.objective, wallMs=result.wall_ms, reason=result.reason,
        assignments=[SolveAssignment(jobId=a.job_id, techId=a.tech_id, bayId=a.bay_id, startMin=a.start_min, endMin=a.end_min)
                     for a in result.assignments.values()],
        violations=validate.find_violations(jobs, techs, bays, result.assignments),
    )


@protected.post("/workflows/booking", response_model=WorkflowResponse)
def run_booking(request: BookingRequest, workflow: SupervisorWorkflow = Depends(get_workflow)) -> WorkflowResponse:
    return workflow.run_booking(request)


@protected.post("/workflows/disruption", response_model=WorkflowResponse)
def run_disruption(request: DisruptionRequest, workflow: SupervisorWorkflow = Depends(get_workflow)) -> WorkflowResponse:
    return workflow.run_disruption(request)


async def _read_limited(file: UploadFile) -> bytes:
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File larger than 8 MB")
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    return data



class RagQuery(BaseModel):
    """Body for /v1/rag/search and /v1/rag/ask."""
    query: str = Field(min_length=2, max_length=500)
    k: int = Field(default=5, ge=1, le=10)
    filters: dict[str, str] | None = None  # e.g. {"language": "hi", "type": "faq"}


@protected.get("/rag/status")
def rag_status(rag: RagService = Depends(get_rag_service)) -> dict:
    return rag.status()


@protected.post("/rag/search")
def rag_search(body: RagQuery, rag: RagService = Depends(get_rag_service)) -> dict:
    """Cited passages from the knowledge base, best first."""
    return rag.search(body.query, body.k, body.filters)


@protected.post("/rag/ask")
def rag_ask(body: RagQuery, rag: RagService = Depends(get_rag_service)) -> dict:
    """A short answer with citations. mode is 'llm' (Gemini wrote it) or 'extractive' (best passage, no LLM)."""
    return rag.ask(body.query, body.k, body.filters)


@protected.post("/rag/ingest")
def rag_ingest(rag: RagService = Depends(get_rag_service)) -> dict:
    """(Re)build the index from the knowledge folder. Safe to call repeatedly."""
    return rag.ingest()


class ChatTurn(BaseModel):
    role: Literal["customer", "assistant"]
    text: str = Field(min_length=1, max_length=600)  # customer turns in the customer's language, assistant turns in English


class AssistantAsk(BaseModel):
    message: str = Field(min_length=2, max_length=600)
    language: str = Field(default="en", pattern="^(en|hi|mr|bn|gu|kn|ml|or|pa|ta|te)(-IN)?$")
    inputEnglish: bool = False  # true when `message` is already English (for example a voice transcript)
    history: list[ChatTurn] = Field(default_factory=list, max_length=6)  # earlier turns, oldest first, for follow-ups
    topic: str = Field(default="", max_length=300)  # the previous reply's `topic`: the chat's subject, kept by the website


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    language: str = Field(default="en", pattern="^(en|hi|mr|bn|gu|kn|ml|or|pa|ta|te)(-IN)?$")


@protected.post("/assistant/ask")
def assistant_ask(body: AssistantAsk, assistant: Assistant = Depends(get_assistant)) -> dict:
    """Question in English, Hindi or Marathi -> cited answer in the same language, plus follow-ups and buttons."""
    return assistant.ask(body.message, body.language, body.inputEnglish, [t.model_dump() for t in body.history],
                         body.topic)


@protected.post("/speech/tts")
def speech_tts(body: SpeakRequest, voice: Voice = Depends(get_voice)) -> dict:
    """Speak text aloud in a natural voice. Returns base64 WAV audio, or 503 when no voice engine is working."""
    audio = voice.speak(body.text, body.language)
    if audio is None:
        raise HTTPException(status_code=503, detail="Text to speech is not available right now (check SARVAM_API_KEY and GEMINI_API_KEY).")
    return {"audioBase64": audio.base64, "mimeType": audio.mime_type, "engine": audio.engine}


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    target: str = Field(pattern="^(en|hi|mr|bn|gu|kn|ml|or|pa|ta|te)(-IN)?$")
    source: str = Field(default="en", pattern="^(en|hi|mr|bn|gu|kn|ml|or|pa|ta|te)(-IN)?$")


@protected.post("/translate")
def translate(body: TranslateRequest, language: SarvamLanguage = Depends(get_language)) -> dict:
    """Translate short text between the 11 supported languages. Used for customer messages (repair updates).
    Sarvam first; the AI model when Sarvam has no key, no credit or fails."""
    result = language.translate(body.text, body.source, body.target)
    if result is None:
        result = _model_translate(body.text, body.source, body.target)
    if result is None:
        raise HTTPException(status_code=503, detail="Translation is not available right now.")
    return {"text": result, "target": body.target}


LANGUAGE_NAMES = {"en": "English", "hi": "Hindi", "mr": "Marathi", "bn": "Bengali", "gu": "Gujarati", "kn": "Kannada",
                  "ml": "Malayalam", "or": "Odia", "pa": "Punjabi", "ta": "Tamil", "te": "Telugu"}


def _model_translate(text: str, source: str, target: str) -> str | None:
    """Backup translation through the configured AI model. None when it is unavailable or answers badly."""
    provider = get_ai_provider()
    if not provider.available:
        return None
    src, dst = LANGUAGE_NAMES[source.split("-")[0]], LANGUAGE_NAMES[target.split("-")[0]]
    answer = provider.generate_json(
        f"You translate customer messages for a car service centre from {src} to {dst}. Keep names, numbers, dates, "
        f"prices, car models and registration numbers exactly as they are. Use plain, polite {dst}. "
        'Reply only with JSON: {"text": "<the translation>"}.',
        text,
    )
    translated = answer.get("text") if isinstance(answer, dict) else None
    return translated.strip() if isinstance(translated, str) and translated.strip() else None


@protected.post("/maintenance/review")
def maintenance_review(body: MaintenanceReview) -> dict:
    """One car's due services -> work already done elsewhere (quoted from its papers) and a reminder message (English)."""
    return MaintenanceWriter(get_ai_provider()).review(body)


class DocumentText(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


@protected.post("/documents/check")
def document_check(body: DocumentText) -> dict:
    """Text of an uploaded paper -> the kinds it shows signs of (best first) and what it says, each value checked against the text."""
    return DocumentChecker(get_ai_provider()).check(body.text)
