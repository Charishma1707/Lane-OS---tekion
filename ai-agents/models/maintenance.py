"""Service reminders: what the backend sends for one car, and what comes back.

The backend decides what is due and what it costs. This service only writes the message and reads the customer's
uploaded papers for work already done at another garage.
"""
from pydantic import BaseModel, Field

from models.intake import CarDocument


class DueItem(BaseModel):
    key: str = Field(min_length=1, max_length=64)
    service: str = Field(min_length=1, max_length=80)
    fault: str = Field(default="", max_length=80)  # the work the service covers, for matching papers
    reason: str = Field(min_length=1, max_length=200)
    priceInr: int = Field(ge=0)


class MaintenanceReview(BaseModel):
    customerName: str = Field(min_length=1, max_length=120)
    car: str = Field(min_length=1, max_length=120)
    items: list[DueItem] = Field(min_length=1, max_length=10)
    documents: list[CarDocument] = Field(default_factory=list, max_length=6)
