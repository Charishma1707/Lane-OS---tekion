"""Plain data classes for the scheduling problem. No OR-Tools imports here, so they load quickly and are easy to build."""
from dataclasses import dataclass, field

DAY_MINUTES = 24 * 60


@dataclass
class JobSpec:
    """One job as the solver sees it: duration, skill, bay kind and time window."""
    job_id: str
    duration: int
    skill: str
    bay_kind: str = "GENERAL"
    ready_min: int = 0  # earliest start (customer slot, parts arrival, "now")
    promised_end_min: int | None = None  # finish promised to the customer
    locked: bool = False  # already started or committed: must not move
    current_tech: str | None = None
    current_bay: str | None = None
    current_start: int | None = None
    weight: int = 1  # tardiness weight; the customer's own job gets a higher one
    language: str | None = None  # the language the customer prefers


@dataclass
class TechSpec:
    """A technician as the solver sees them: skills, shift, availability, languages and rating."""
    tech_id: str
    skills: set[str]
    shift_start: int = 9 * 60
    shift_end: int = 18 * 60
    available: bool = True
    languages: set[str] = field(default_factory=set)
    rating: float | None = None  # average of customer ratings, 1 to 5


@dataclass
class BaySpec:
    """A service bay, its kind and whether it can be used."""
    bay_id: str
    kind: str = "GENERAL"
    available: bool = True


@dataclass
class Assignment:
    """Where and when one job runs."""
    job_id: str
    tech_id: str
    bay_id: str
    start_min: int
    end_min: int


@dataclass
class ScheduleResult:
    """Solver status, the assignments found and solver statistics."""
    status: str  # optimal | feasible | infeasible
    assignments: dict[str, Assignment] = field(default_factory=dict)
    objective: float | None = None
    wall_ms: int = 0
    reason: str | None = None  # why it was infeasible, when we can tell
