"""Request/response models for the raw solver endpoint (/v1/schedule/solve)."""
from pydantic import BaseModel, Field


class SolveJob(BaseModel):
    jobId: str
    durationMin: int = Field(gt=0, le=600)
    skill: str
    bayKind: str = "GENERAL"
    readyMin: int = 0
    promisedEndMin: int | None = None
    locked: bool = False
    currentTech: str | None = None
    currentBay: str | None = None
    currentStart: int | None = None
    weight: int = 1


class SolveTech(BaseModel):
    techId: str
    skills: list[str]
    shiftStartMin: int = 9 * 60
    shiftEndMin: int = 18 * 60
    available: bool = True


class SolveBay(BaseModel):
    bayId: str
    kind: str = "GENERAL"
    available: bool = True


class SolveRequest(BaseModel):
    jobs: list[SolveJob]
    technicians: list[SolveTech]
    bays: list[SolveBay]
    timeLimitSec: float = Field(default=5.0, gt=0, le=30)


class SolveAssignment(BaseModel):
    jobId: str
    techId: str
    bayId: str
    startMin: int
    endMin: int


class SolveResponse(BaseModel):
    status: str
    objective: float | None
    wallMs: int
    reason: str | None = None
    assignments: list[SolveAssignment]
    violations: list[str]
