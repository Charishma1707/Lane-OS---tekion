"""Maintenance Writer: turns "these services are due" into a reminder the customer wants to read.

The backend has already decided what is due and what it costs, from the database. The model only
1. points at work the customer's own invoices show was done at another garage, quoting the invoice, and
2. writes the message.
Both are checked: a quote that is not in the paper, or not about that work, is dropped; a message that names a price
we did not give, or leaves out a service that is still due, is replaced by a plain template.
"""
import json
import re

from models.maintenance import DueItem, MaintenanceReview
from prompts import load_prompt
from providers.ai_provider import AIProvider

_GENERIC = {"service", "repair", "replacement", "check", "due", "and", "the", "for", "with", "general"}


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2}


def _flat(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def _rupees(amount: int) -> str:
    return f"₹{amount:,}"


def _prices_in(text: str) -> set[int]:
    return {int(m.replace(",", "")) for m in re.findall(r"(?:₹|rs\.?|inr)\s*([\d,]+)", text, re.I) if m.replace(",", "")}


class MaintenanceWriter:
    """Writes the service-due reminder and spots work the customer's invoices show was done elsewhere."""

    def __init__(self, provider: AIProvider):
        self.provider = provider

    def review(self, request: MaintenanceReview) -> dict:
        """Return the items done elsewhere, the reminder text (None when nothing is left) and whether a model wrote it."""
        answer = self._ask(request) or {}
        done, all_claims_held = self._done_elsewhere(request, answer.get("doneElsewhere"))
        remaining = [item for item in request.items if item.key not in {d["key"] for d in done}]
        if not remaining:
            return {"doneElsewhere": done, "message": None, "mode": "llm" if answer else "template"}
        message = self._checked_message(answer, remaining) if all_claims_held else None
        if message:
            return {"doneElsewhere": done, "message": message, "mode": "llm"}
        return {"doneElsewhere": done, "message": self._template(request, remaining), "mode": "template"}

    def _ask(self, request: MaintenanceReview) -> dict | None:
        if not getattr(self.provider, "available", True):
            return None
        payload = {
            "customerName": request.customerName, "car": request.car,
            "items": [item.model_dump() for item in request.items],
            "documents": [{"number": n, "type": d.type, "title": d.title, "when": d.when, "text": d.text}
                          for n, d in enumerate(request.documents, start=1)],
        }
        try:
            reply = self.provider.generate_json(load_prompt("maintenance_message"), json.dumps(payload, ensure_ascii=False))
        except Exception:  # the model being down must never stop a reminder
            return None
        return reply if isinstance(reply, dict) else None

    @staticmethod
    def _done_elsewhere(request: MaintenanceReview, claims) -> tuple[list[dict], bool]:
        """Claims that hold up: the quote is in that paper and is about that service's work."""
        items = {item.key: item for item in request.items}
        held, all_held = [], True
        for claim in claims if isinstance(claims, list) else []:
            try:
                item = items[str(claim["key"])]
                document = request.documents[int(claim["document"]) - 1]
                evidence = str(claim["evidence"]).strip()[:200]
            except (KeyError, IndexError, TypeError, ValueError):
                all_held = False
                continue
            about_this = _words(evidence) & ((_words(item.service) | _words(item.fault)) - _GENERIC)
            if evidence and _flat(evidence) in _flat(document.text) and about_this and item.key not in {h["key"] for h in held}:
                held.append({"key": item.key, "evidence": evidence, "document": document.title, "when": document.when})
            else:
                all_held = False
        return held, all_held

    @staticmethod
    def _checked_message(answer: dict, remaining: list[DueItem]) -> dict | None:
        title, body = str(answer.get("title") or "").strip(), str(answer.get("body") or "").strip()
        if not title or not body or len(title) > 80 or len(body) > 700:
            return None
        if not all(item.service.lower() in body.lower() for item in remaining):
            return None
        if not _prices_in(f"{title} {body}") <= {item.priceInr for item in remaining}:
            return None
        return {"title": title, "body": body}

    @staticmethod
    def _template(request: MaintenanceReview, remaining: list[DueItem]) -> dict:
        lines = " ".join(f"{item.service}: {item.reason}, from {_rupees(item.priceInr)}." for item in remaining)
        return {
            "title": f"Service due for your {request.car}",
            "body": f"Hello {request.customerName}, your {request.car} is due for service. {lines} You can book a time in the app in about two minutes.",
        }
