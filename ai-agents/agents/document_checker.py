"""Document Checker: says what kind of paper an upload is and picks out what it says about the car and the work.

Used when a customer adds an invoice, service report or warranty paper to a car. The backend compares the result with
the car in the database. Every value is checked against the text: the kind needs words that papers of that kind use,
and a number, date or name is kept only when the paper says it. The model can only add or confirm, never invent.
"""
import re
from datetime import date

from agents.document_reader import _ODOMETER, _PLATE, _checked
from prompts import load_prompt
from providers.ai_provider import AIProvider

KINDS = ("INVOICE", "SERVICE_REPORT", "WARRANTY", "INSURANCE", "REGISTRATION")
_SIGNS = {
    "WARRANTY": r"warrant(?:y|ies)",
    "INSURANCE": r"insurance|insured|policy no|premium|\bidv\b",
    "REGISTRATION": r"certificate of registration|registration certificate|form 23|registering authority|date of registration",
    "INVOICE": r"invoice|\bbill\b|cash memo|\bgst\b|grand total|amount payable|total amount|net payable|receipt",
    "SERVICE_REPORT": r"service report|job card|work done|repair order|jobs? performed|service record|inspection report|\bchecked\b|\breplaced\b|\bchanged\b",
}
_MAKES = ("Maruti Suzuki", "Maruti", "Suzuki", "Toyota", "Honda", "Tata", "Hyundai", "Mahindra", "Kia", "MG", "Renault", "Nissan",
          "Skoda", "Volkswagen", "Ford", "Jeep", "Citroen", "BMW", "Mercedes-Benz", "Audi")
_MAKE_MODEL = re.compile(r"\b(" + "|".join(re.escape(m) for m in _MAKES) + r")[ \t]+([A-Z][A-Za-z0-9-]+(?:[ \t]+[A-Z][a-z][A-Za-z0-9-]*)?)")
_VIN = re.compile(r"\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-Z])[A-HJ-NPR-Z0-9]{17}\b")
_MONTHS = {m: i for i, m in enumerate(("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"), start=1)}
_DATE = re.compile(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})|(\d{1,2})[ -]([A-Za-z]{3,9})[ -,]*(\d{4})")
_TOTAL = re.compile(r"(?:grand total|total amount|amount payable|net payable|total)\D{0,15}?(\d[\d,]*)(?:\.\d{1,2})?", re.I)


def _dates(text: str) -> list[tuple[int, date]]:
    """Every date written in the text, with where it starts. Day first, as in India."""
    found = []
    for m in _DATE.finditer(text):
        try:
            if m.group(1):
                found.append((m.start(), date(int(m.group(3)), int(m.group(2)), int(m.group(1)))))
            elif (month := _MONTHS.get(m.group(5)[:3].lower())) is not None:
                found.append((m.start(), date(int(m.group(6)), month, int(m.group(4)))))
        except ValueError:
            continue
    return found


def _date_after(text: str, label: str, dates: list[tuple[int, date]]) -> str | None:
    for match in re.finditer(label, text, re.I):
        after = [d for start, d in dates if 0 <= start - match.end() <= 25]
        if after:
            return after[0].isoformat()
    return None


def _words(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def _phrase(value, text: str, limit: int) -> str | None:
    phrase = str(value or "").strip()[:limit]
    return phrase if _words(phrase) and _words(phrase) <= _words(text) else None


class DocumentChecker:
    """Classifies a customer's paper (invoice, warranty, repair report) and extracts only facts written in it."""

    def __init__(self, provider: AIProvider):
        self.provider = provider

    def check(self, text: str) -> dict:
        """Return the likely kinds (best first) and the checked fields for this document text."""
        answer = self._ask(text)
        scores = {kind: len(re.findall(pattern, text, re.I)) for kind, pattern in _SIGNS.items()}
        kinds = sorted((k for k in KINDS if scores[k]), key=lambda k: -scores[k])
        if answer.get("kind") in kinds:  # the model may choose among the kinds the paper shows signs of, not add one
            kinds.remove(answer["kind"])
            kinds.insert(0, answer["kind"])
        return {"kinds": kinds, "fields": self._fields(text, answer)}

    def _ask(self, text: str) -> dict:
        if not getattr(self.provider, "available", True):
            return {}
        try:
            reply = self.provider.generate_json(load_prompt("document_check"), text[:6000])
        except Exception:
            return {}
        return reply if isinstance(reply, dict) else {}

    @staticmethod
    def _fields(text: str, answer: dict) -> dict:
        dates = _dates(text)
        written = {d.isoformat() for _, d in dates}
        upper = text.upper()
        rules: dict = {
            "date": _date_after(text, r"(?:invoice|service|job card|bill|report)?\s*date", dates),
            "warrantyUntil": _date_after(text, r"valid until|valid till|valid upto|expires on|expiry|ends on|warranty until", dates),
            "vin": (_VIN.search(upper) or [None])[0],
            "registrationNo": (_PLATE.search(upper) or [None])[0],
        }
        if match := _MAKE_MODEL.search(text):
            rules["make"], rules["model"] = match.group(1), match.group(2)
        if match := _ODOMETER.search(text):
            rules["odometerKm"] = match.group(1)
        totals = [int(m.replace(",", "")) for m in _TOTAL.findall(text) if m.replace(",", "").isdigit()]
        if totals:
            rules["amountInr"] = totals[-1]  # the last total on a bill is the one paid

        numbers = set(re.findall(r"\d+", text.replace(",", "")))
        fields: dict = {}
        for key in ("registrationNo", "make", "model", "odometerKm"):
            value = _checked(key, answer.get(key), text)
            fields[key] = value if value is not None else _checked(key, rules.get(key), text)
        vin = str(answer.get("vin") or "").upper()
        fields["vin"] = vin if _VIN.fullmatch(vin) and vin in upper else rules["vin"]
        for key in ("date", "warrantyUntil"):
            value = str(answer.get(key) or "")
            fields[key] = value if value in written else rules[key]
        amount = answer.get("amountInr")
        fields["amountInr"] = amount if isinstance(amount, int) and 0 < amount < 10_000_000 and str(amount) in numbers else rules.get("amountInr")
        fields["garage"] = _phrase(answer.get("garage"), text, 60)
        fields["work"] = _phrase(answer.get("work"), text, 120)
        return {k: v for k, v in fields.items() if v not in (None, "")}
