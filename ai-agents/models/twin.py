"""Digital-twin state the Node backend sends with each request (the AI service is stateless).

All times are minutes since local (IST) midnight of the plan day, so the solver works with small integers
and Node converts to/from real timestamps.
"""
from pydantic import BaseModel, Field


class TechnicianState(BaseModel):
    id: str
    name: str
    skills: list[str]
    available: bool = True
    shiftStartMin: int = 9 * 60
    shiftEndMin: int = 18 * 60
    languages: list[str] = []
    rating: float | None = None


class BayState(BaseModel):
    id: str
    code: str
    kind: str = "GENERAL"
    available: bool = True


# Extra tardiness weight per severity: a delayed HIGH-severity repair costs more than a delayed LOW one.
SEVERITY_WEIGHT = {"LOW": 1, "MEDIUM": 1, "HIGH": 2}


class JobState(BaseModel):
    appointmentId: str
    label: str  # service type shown in explanations
    customerName: str = "Customer"
    vehicleLabel: str = ""
    skill: str
    bayKind: str = "GENERAL"
    durationMin: int
    status: str = "CONFIRMED"
    techId: str | None = None
    bayId: str | None = None
    startMin: int | None = None  # current planned start (slot)
    endMin: int | None = None
    partIds: list[str] = Field(default_factory=list)
    partsReadyMin: int | None = None  # None = parts already in stock
    promisedEndMin: int | None = None  # finish time promised to the customer
    severity: str = "MEDIUM"  # LOW | MEDIUM | HIGH, from the diagnosis; HIGH jobs are protected harder by the solver
    diagnosisConfidence: float | None = None  # calibrated diagnosis confidence (vision + retrieval + part fit), if known
    language: str | None = None  # the language the customer prefers


class PartInfo(BaseModel):
    partId: str
    sku: str
    name: str
    unitPriceInr: int
    safetyCritical: bool = False
    ownStock: int = 0


class StockLocation(BaseModel):
    """Stock held by a sister dealership (a transfer candidate)."""
    kind: str = "SISTER_DEALER"
    name: str
    city: str
    partId: str
    quantity: int
    transferLeadMin: int = 60


class SupplierInfo(BaseModel):
    id: str
    name: str
    kind: str  # VENDOR | MARKETPLACE | REFURBISHED
    city: str
    leadTimeHrs: int
    reliability: float = 0.9


class TwinSnapshot(BaseModel):
    nowMin: int = 11 * 60
    technicians: list[TechnicianState]
    bays: list[BayState]
    jobs: list[JobState]
    parts: list[PartInfo] = Field(default_factory=list)
    stockLocations: list[StockLocation] = Field(default_factory=list)
    suppliers: list[SupplierInfo] = Field(default_factory=list)
