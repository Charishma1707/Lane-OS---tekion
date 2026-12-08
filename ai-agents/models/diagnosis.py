"""Request and response models for `POST /diagnose`: the complaint, the car and its history in; the
likely fault, service, price, confidence breakdown and follow-up question out."""
from pydantic import BaseModel, Field


class ImageInput(BaseModel):
    mimeType: str = "image/jpeg"
    dataBase64: str


class VehicleInfo(BaseModel):
    make: str
    model: str
    year: int | None = None
    odometerKm: int | None = None


class HistoricalRepair(BaseModel):
    fault: str
    summary: str = ""


class HistoryItem(BaseModel):
    fault: str
    summary: str = ""
    performedAt: str | None = None


class DiagnoseRequest(BaseModel):
    complaintText: str
    language: str = "en"
    vehicle: VehicleInfo
    images: list[ImageInput] = Field(default_factory=list)
    historicalRepairs: list[HistoricalRepair] = Field(default_factory=list)
    previousAnswer: str | None = None  # customer's reply to an earlier follow-up question
    round: int = 0  # how many follow-up questions the customer has already answered
    latestAnswer: str | None = None  # the customer's newest answer on its own
    context: dict = Field(default_factory=dict)  # facts gathered so far by the interview
    history: list[HistoryItem] = Field(default_factory=list)  # this car's recent repairs


class ConfidenceBreakdown(BaseModel):
    classProbability: float  # how strongly text (+ vision) points at this fault
    retrievalAgreement: float  # agreement with similar past repairs
    partFit: float  # does a compatible part exist for this vehicle
    raw: float  # weighted blend before calibration
    calibrated: float


class DiagnosisResult(BaseModel):
    fault: str
    serviceType: str
    skill: str
    bayKind: str
    severity: str
    confidence: float
    confidenceBreakdown: ConfidenceBreakdown
    estimatedMinutes: int
    estimatedCostInr: int
    followUpQuestion: str | None
    requiresApproval: bool
    explanation: str
    parts: list[dict] = Field(default_factory=list)  # always empty: parts are the technician's decision
    alternatives: list[dict]  # runner-up faults with probability
    visionSummary: str | None = None
    context: dict = Field(default_factory=dict)  # structured facts from the interview
    safetyWarning: str | None = None
    source: str  # which provider produced the classification: gemini | rules
