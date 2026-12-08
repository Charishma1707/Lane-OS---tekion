"""Request/response contracts for the Supervisor workflows (booking and disruption)."""
from typing import Literal

from pydantic import BaseModel, Field

from models.twin import JobState, TwinSnapshot

DisruptionType = Literal["PARTS_DELAY", "NO_SHOW", "WALK_IN", "TECH_UNAVAILABLE"]


class CustomerInfo(BaseModel):
    name: str = "Customer"
    language: str = "en"


class DisruptionEvent(BaseModel):
    type: DisruptionType
    appointmentId: str | None = None  # affected job (not needed for WALK_IN)
    partId: str | None = None  # PARTS_DELAY: which part slipped
    delayMinutes: int = 240  # PARTS_DELAY: how far the supplier ETA slipped
    technicianId: str | None = None  # TECH_UNAVAILABLE
    newJob: JobState | None = None  # WALK_IN


class DisruptionRequest(BaseModel):
    event: DisruptionEvent
    snapshot: TwinSnapshot
    customer: CustomerInfo = Field(default_factory=CustomerInfo)


class BookingRequest(BaseModel):
    job: JobState
    preferredStartMin: int | None = None
    snapshot: TwinSnapshot
    customer: CustomerInfo = Field(default_factory=CustomerInfo)


class LogStep(BaseModel):
    agent: str
    step: str
    summary: str
    durationMs: int = 0
    input: dict | None = None
    output: dict | None = None


class Placement(BaseModel):
    appointmentId: str
    techId: str
    bayId: str
    startMin: int
    endMin: int


class JobChange(BaseModel):
    appointmentId: str
    before: Placement | None
    after: Placement
    explanation: str


class PartOption(BaseModel):
    sourceKind: str  # OWN_STORE | SISTER_DEALER | VENDOR | MARKETPLACE | REFURBISHED
    sourceName: str
    quantity: int
    unitPriceInr: int
    readyMin: int  # minute of day the part is on the shop floor
    reliability: float
    score: float
    needsApproval: bool
    note: str


class CustomerMessage(BaseModel):
    title: str
    body: str
    emailSubject: str
    emailBody: str
    language: str = "en"


class SolverInfo(BaseModel):
    status: str
    objective: float | None = None
    wallMs: int = 0
    jobsPlanned: int = 0


class Decision(BaseModel):
    summary: str
    primary: JobChange | None = None  # the customer's job
    changes: list[JobChange] = Field(default_factory=list)  # every job that moved
    chosenPart: PartOption | None = None
    partOptions: list[PartOption] = Field(default_factory=list)
    solver: SolverInfo | None = None
    explanation: list[str] = Field(default_factory=list)
    confidence: float = 1.0
    requiresApproval: bool = False
    approvalReasons: list[str] = Field(default_factory=list)
    etaDeltaMin: int | None = None
    customerMessage: CustomerMessage | None = None
    analytics: dict = Field(default_factory=dict)


class WorkflowResponse(BaseModel):
    trigger: str
    status: Literal["COMPLETED", "AWAITING_APPROVAL", "FAILED"]
    decision: Decision | None = None
    steps: list[LogStep] = Field(default_factory=list)
    totalMs: int = 0
    error: str | None = None
