"""Interview Agent: turns the customer's answers into structured facts and decides the next question.

With an AI provider it reads each answer, fills the facts, and writes the next question in the customer's language,
using what we already know about the car. Without one (or when the provider fails) it falls back to keyword rules and a
fixed question list, so the booking flow never stops.
"""
import json
import logging
import re

from models.diagnosis import DiagnoseRequest
from models.service_catalog import FaultProfile
from prompts import load_prompt
from providers.ai_provider import AIProvider
from tools.safety import red_flag

log = logging.getLogger(__name__)

MIN_QUESTIONS = 3  # always learn a little more before finalising
MAX_QUESTIONS = 5  # never an endless quiz
SLOTS = ("where", "symptom", "onset", "frequency", "conditions", "warningLights", "smellsLeaks", "recentWork")
REQUIRED = ("symptom", "onset", "frequency", "warningLights")  # the facts a technician needs most
LANGUAGE_NAME = {"en": "English", "hi": "Hindi", "mr": "Marathi", "bn": "Bengali", "gu": "Gujarati", "kn": "Kannada",
                 "ml": "Malayalam", "or": "Odia", "pa": "Punjabi", "ta": "Tamil", "te": "Telugu"}

SLOT_QUESTIONS = {
    "onset": "When did you first notice this, and has it got worse?",
    "frequency": "Does it happen all the time, or only in some conditions (cold start, rain, high speed, turning)?",
    "warningLights": "Is any warning light on the dashboard?",
    "smellsLeaks": "Do you notice any smell, smoke or leak?",
    "recentWork": "Has anything been repaired or changed on the car recently?",
    "where": "Where on the car do you notice it (front, rear, left, right, engine, wheels)?",
}
# Faults where a photo genuinely helps. For sounds, brakes, starting, cooling and the like a photo adds nothing, so none is requested.
PHOTO_HELPS = {"Coolant Leak", "Headlight Failure", "Wheel Alignment Drift"}
RULES = {  # slot -> pattern the customer's own words must match
    "onset": r"\b(?:since|ago|began|started|first|yesterday|last (?:week|month)|days?|weeks?|months?)\b",
    "frequency": r"\b(?:always|every time|all the time|sometimes|only when|only after|occasionally|often)\b",
    "conditions": r"\b(?:cold|rain|speed|turning|bumps?|morning|highway|uphill|reverse|idle|idling)\b",
    "warningLights": r"\b(?:warning light|dashboard light|check engine|abs light|battery light|no (?:warning )?light)\b",
    "smellsLeaks": r"\b(?:smell|smoke|leak|leaking|fluid|oil on)\b",
    "recentWork": r"\b(?:recently (?:repaired|changed|replaced|serviced)|just (?:changed|replaced|serviced)|new (?:pads|tyres|battery))\b",
    "where": r"\b(?:front|rear|back|left|right|engine|wheel|bonnet|dashboard|steering)\b",
}


class InterviewResult:
    """Facts gathered so far, the next question (or None), any safety warning, and which source produced them."""

    def __init__(self, facts: dict, question: str | None, safety_warning: str | None, source: str):
        self.facts, self.question, self.safety_warning, self.source = facts, question, safety_warning, source


class InterviewAgent:
    """Chooses the next follow-up question for a diagnosis, by model when available and by rules otherwise."""

    def __init__(self, provider: AIProvider):
        self._provider = provider

    def run(self, request: DiagnoseRequest, profile: FaultProfile, alternatives: list[str], confidence: float, threshold: float) -> InterviewResult:
        """Update the interview facts from the latest answer and decide the next question and safety warning."""
        facts = {k: v for k, v in (request.context or {}).items() if k in SLOTS and v}
        asked_keys: list[str] = [str(k) for k in (request.context or {}).get("_asked", [])]  # which fallback questions were already used
        said = request.latestAnswer or request.complaintText
        asked = request.round

        llm = self._ask_model(request, profile, alternatives, facts, said, asked)
        if llm:
            facts.update(llm["facts"])
        else:
            facts.update(self._rule_facts(said, facts, first=asked == 0, complaint=request.complaintText))

        warning = (llm or {}).get("safetyWarning") or self._rule_warning(request.complaintText + " " + (request.latestAnswer or ""))
        model_question = (llm or {}).get("nextQuestion")
        if llm and llm.get("asksForPhoto"):
            if "photo" in asked_keys:
                model_question = None  # it already asked once; do not nag
            else:
                asked_keys.append("photo")
        question, key = self._decide(asked, confidence, threshold, facts, request, profile, model_question, asked_keys, llm is not None, warning)
        if key:
            asked_keys.append(key)
        facts["_asked"] = asked_keys
        return InterviewResult(facts, question, warning, "model" if llm else "rules")

    # ---- decision -----------------------------------------------------------------------------

    @staticmethod
    def _decide(asked: int, confidence: float, threshold: float, facts: dict, request: DiagnoseRequest, profile: FaultProfile,
                model_question: str | None, used: list[str], model_ok: bool = False, warning: str | None = None) -> tuple[str | None, str | None]:
        """Returns (question, key). The key names a fixed-list question so it is never asked twice."""
        enough = all(facts.get(slot) for slot in REQUIRED)
        if asked >= MAX_QUESTIONS or (asked >= MIN_QUESTIONS and (confidence >= threshold or enough)):
            return None, None
        if model_question:
            return model_question, None
        if model_ok and asked >= MIN_QUESTIONS:
            return None, None  # the model judged it has enough, and the minimum is met
        wants_photo = profile.fault in PHOTO_HELPS and not warning and "photo" not in used and not request.images
        photo = ("Could you send a clear photo of the affected part?", "photo") if wants_photo else None
        fault = (profile.follow_up_question, "fault") if "fault" not in used and profile.follow_up_question and not model_ok else None
        if photo and not model_ok:
            return photo
        if fault:
            return fault
        for slot in ("onset", "frequency", "warningLights", "smellsLeaks", "recentWork", "where"):
            if slot not in used and not facts.get(slot):
                return SLOT_QUESTIONS[slot], slot
        return photo or (None, None)  # everything asked: never repeat, just stop

    # ---- model ---------------------------------------------------------------------------------

    def _ask_model(self, request: DiagnoseRequest, profile: FaultProfile, alternatives: list[str], facts: dict, said: str, asked: int) -> dict | None:
        if not self._provider.available:
            return None
        vehicle = request.vehicle
        payload = {
            "replyLanguage": LANGUAGE_NAME.get(request.language, "English"),
            "vehicle": {"make": vehicle.make, "model": vehicle.model, "year": vehicle.year, "mileageKm": vehicle.odometerKm},
            "carHistory": [{"fault": h.fault, "summary": h.summary, "when": h.performedAt} for h in request.history[:6]],
            "complaint": request.complaintText, "latestAnswer": request.latestAnswer, "factsSoFar": facts,
            "likelyFaults": [profile.fault, *alternatives[:2]], "questionsAlreadyAsked": asked, "photosUploaded": len(request.images),
            "photoAlreadyRequested": "photo" in [str(k) for k in (request.context or {}).get("_asked", [])],
        }
        try:
            reply = self._provider.generate_json(load_prompt("interview_system"), json.dumps(payload, ensure_ascii=False))
        except Exception as exc:  # a provider must never break a diagnosis
            log.warning("interview model failed: %s", exc)
            return None
        if not isinstance(reply, dict):
            return None
        raw = reply.get("facts") if isinstance(reply.get("facts"), dict) else {}
        clean = {k: str(v).strip()[:200] for k, v in raw.items() if k in SLOTS and isinstance(v, (str, int, float)) and str(v).strip()}
        question = reply.get("nextQuestion")
        warning = reply.get("safetyWarning")
        return {
            "facts": clean,
            "asksForPhoto": reply.get("asksForPhoto") is True,
            "nextQuestion": question.strip()[:300] if isinstance(question, str) and question.strip().lower() != "null" and question.strip() else None,
            "safetyWarning": warning.strip()[:300] if isinstance(warning, str) and warning.strip().lower() != "null" and warning.strip() else None,
        }

    # ---- rules ---------------------------------------------------------------------------------

    @staticmethod
    def _rule_facts(said: str, known: dict, first: bool, complaint: str) -> dict:
        found: dict[str, str] = {}
        lower = said.lower()
        for slot, pattern in RULES.items():
            match = re.search(pattern, lower)
            if match and slot not in known:
                found[slot] = said.strip()[:200]
        if first and "symptom" not in known:
            found["symptom"] = complaint.strip()[:200]
        elif "symptom" not in known and said.strip():
            found["symptom"] = said.strip()[:200]
        return found

    @staticmethod
    def _rule_warning(text: str) -> str | None:
        """The same red flags the assistant uses (tools/safety.py), so both chats give the same advice."""
        flag = red_flag(text)
        return flag.advice if flag else None
