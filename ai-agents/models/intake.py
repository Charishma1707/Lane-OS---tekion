"""One turn of the intake chat: what the backend sends and what it gets back.

The service keeps nothing between turns. The backend sends the whole conversation, the car's history and the services
from the database, and stores the result.
"""
from typing import Literal

from pydantic import BaseModel, Field

from models.diagnosis import DiagnosisResult, HistoricalRepair, HistoryItem, ImageInput, VehicleInfo
from models.workflow import LogStep

Category = Literal["FAULT", "ACCIDENT", "ROUTINE", "NOT_CAR", "QUESTION"]
Action = Literal["ASK", "ASK_PHOTO", "FINISH"]
INSPECTION_FAULT = "Needs inspection"


class IntakeMessage(BaseModel):
    sender: Literal["CUSTOMER", "ASSISTANT"]
    kind: Literal["TEXT", "QUESTION", "PHOTO_REQUEST", "SAFETY", "SUMMARY"] = "TEXT"
    text: str


class ServiceOption(BaseModel):
    """A bookable service from the database. Times and prices come from here, never from the model."""
    fault: str
    serviceType: str
    skill: str
    bayKind: str
    severity: str
    durationMin: int
    laborInr: int
    partCode: str | None = None
    safetyCritical: bool = False
    description: str = ""


class PastComplaint(BaseModel):
    text: str
    when: str | None = None


class CarDocument(BaseModel):
    """One of the customer's own papers for this car (a repair report, invoice or warranty), as read when it was added."""
    type: str
    title: str = ""
    when: str | None = None
    text: str = Field(default="", max_length=4000)


class IntakeRequest(BaseModel):
    language: str = "en"
    vehicle: VehicleInfo
    messages: list[IntakeMessage] = Field(min_length=1)  # oldest first; the last one is the new customer message
    newImages: list[ImageInput] = Field(default_factory=list)
    photoNotes: list[str] = Field(default_factory=list)  # what earlier photos showed
    facts: dict = Field(default_factory=dict)
    history: list[HistoryItem] = Field(default_factory=list)
    pastComplaints: list[PastComplaint] = Field(default_factory=list)
    services: list[ServiceOption] = Field(default_factory=list)
    historicalRepairs: list[HistoricalRepair] = Field(default_factory=list)
    documents: list[CarDocument] = Field(default_factory=list)  # newest first


class IntakeResult(BaseModel):
    category: Category
    action: Action
    reply: str | None
    safetyWarning: str | None
    photoSummary: str | None
    needsInspection: bool
    diagnosis: DiagnosisResult | None
    source: str  # the provider that answered, or "rules" when the backup rules did
    steps: list[LogStep]
