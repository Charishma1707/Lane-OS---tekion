"""Document Reader: picks vehicle details out of the text of a registration certificate or a past invoice.

It only extracts. Every value, whether the model or a rule found it, is checked against the text and dropped
if the document does not say it. The customer then confirms or corrects what is shown before anything is saved.
"""
import re
from datetime import date

from prompts import load_prompt
from providers.ai_provider import AIProvider

# State, district, at least one series letter, number: MH 12 AB 4821. Without the series letter an invoice number
# such as "SM-20931" looked like a plate, and a real paper for this car was refused as one for another car.
_PLATE = re.compile(r"\b[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}\b")
_PLATE_ONLY = re.compile(r"^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$")
_FUELS = {  # checked in this order: a hybrid also says petrol
    "HYBRID": r"hybrid", "ELECTRIC": r"electric|\bev\b|battery operated", "CNG": r"\bcng\b",
    "DIESEL": r"diesel", "PETROL": r"petrol",
}
_ODOMETER = re.compile(r"(?:odo(?:meter)?(?: reading)?|km reading|kms? run|mileage)\D{0,12}?(\d[\d,]{0,8})", re.I)
_MAKE = re.compile(r"(?:maker'?s? name|manufacturer|^make)[ \t]*[:\-][ \t]*(.+)", re.I | re.M)
_MODEL = re.compile(r"^model(?: name)?[ \t]*[:\-][ \t]*(.+)", re.I | re.M)
_MADE = re.compile(r"(?:mfg|manufactur\w*|model year)\D{0,15}?((?:19|20)\d{2})", re.I)
_SERVICE_DATE = re.compile(r"(?:invoice|service|job card|bill) date\D{0,6}?(\d{1,2})[./-](\d{1,2})[./-](\d{4})", re.I)


def _plate(value: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", value.upper())


def _iso(day: str) -> date | None:
    try:
        return date.fromisoformat(day)
    except ValueError:
        return None


def _by_rules(text: str) -> dict:
    """What labelled lines say, for when the model cannot answer."""
    found: dict = {}
    lowered = text.lower()
    if match := _PLATE.search(text.upper()):
        found["registrationNo"] = match.group()
    for key, pattern in (("make", _MAKE), ("model", _MODEL), ("odometerKm", _ODOMETER), ("year", _MADE)):
        if match := pattern.search(text):
            found[key] = match.group(1).strip()
    if found.get("year") is None and (match := re.search(r"year of mfg\D{0,8}\d{1,2}[./-]((?:19|20)\d{2})", text, re.I)):
        found["year"] = match.group(1)
    found["fuelType"] = next((fuel for fuel, pattern in _FUELS.items() if re.search(pattern, lowered)), None)
    if match := _SERVICE_DATE.search(text):
        day, month, year = (int(part) for part in match.groups())
        found["lastServiceDate"] = f"{year:04d}-{month:02d}-{day:02d}"
    if re.search(r"certificate of registration|registration certificate", lowered):
        found["documentType"] = "REGISTRATION"
    elif re.search(r"invoice|job card|\bbill\b", lowered):
        found["documentType"] = "INVOICE"
    return found


def _checked(key: str, value, text: str):
    """The value in its stored form, or None when the document does not support it."""
    if value is None or value == "":
        return None
    lowered = text.lower()

    def words(phrase) -> list[str]:
        return re.findall(r"[a-z0-9]+", str(phrase).lower())

    if key == "registrationNo":
        plate = _plate(str(value))
        return plate if _PLATE_ONLY.match(plate) and plate in _plate(text) else None
    if key in ("make", "model"):
        phrase = str(value).strip()[:40]
        return phrase if words(phrase) and set(words(phrase)) <= set(words(text)) else None
    if key == "lastServiceName":
        phrase = str(value).strip()[:80]
        return phrase if words(phrase) and set(words(phrase)) <= set(words(text)) else None
    if key == "fuelType":
        fuel = str(value).upper()
        return fuel if fuel in _FUELS and re.search(_FUELS[fuel], lowered) else None
    if key in ("year", "odometerKm"):
        try:
            number = int(str(value).replace(",", ""))
        except ValueError:
            return None
        low, high = (1990, date.today().year + 1) if key == "year" else (0, 1_000_000)
        return number if low <= number <= high and str(number) in text.replace(",", "") else None
    if key == "lastServiceDate":
        day = _iso(str(value))
        return day.isoformat() if day and 1990 <= day.year and day <= date.today() and str(day.year) in text else None
    return None


FIELDS = ("registrationNo", "make", "model", "year", "fuelType", "odometerKm", "lastServiceDate", "lastServiceName")


class DocumentReader:
    """Reads a registration certificate or invoice to prefill the Add vehicle form."""

    def __init__(self, provider: AIProvider):
        self.provider = provider

    def read(self, text: str) -> dict:
        """Return the document type and the fields whose values are actually written in `text`."""
        answer = self.provider.generate_json(load_prompt("document_fields"), text[:6000]) or {}
        rules = _by_rules(text)
        kind = answer.get("documentType") if answer.get("documentType") in ("REGISTRATION", "INVOICE") else rules.get("documentType", "OTHER")
        fields = {}
        for key in FIELDS:
            if key.startswith("lastService") and kind != "INVOICE":
                continue  # a certificate's dates are not service dates
            value = _checked(key, answer.get(key), text)
            if value is None:
                value = _checked(key, rules.get(key), text)
            if value is not None:
                fields[key] = value
        return {"documentType": kind, "fields": fields}
