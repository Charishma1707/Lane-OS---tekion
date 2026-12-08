"""The steps of the intake graph. Each node takes the state and returns only what it adds.

The model reads and phrases; code decides what is allowed. The list of services, times and prices are enforced here,
the question rules in intake_questions.py, and every step has a backup that works without a model.
"""
import base64
import json
import logging
import re
import time

from agents.diagnosis_agent import LLM_WEIGHT, VISION_AGREEMENT_BONUS, DiagnosisAgent
from agents.interview_agent import LANGUAGE_NAME, SLOTS, InterviewAgent
from agents.router_agent import asks_for_information
from models.diagnosis import ConfidenceBreakdown, DiagnosisResult
from models.intake import INSPECTION_FAULT, IntakeRequest, ServiceOption
from models.service_catalog import FAULTS_BY_NAME, FaultProfile
from models.workflow import LogStep
from prompts import load_prompt
from providers.ai_provider import AIProvider
from providers.sarvam_language import SarvamLanguage
from tools import confidence, retrieval, text_rules
from tools.off_topic import POLITE_REPLY, is_off_topic, is_rude
from workflows.intake_questions import (
    MAX_PHOTO_REQUESTS,
    MAX_QUESTIONS,
    MIN_QUESTIONS,
    asked_count,
    backup_question,
    minimum_questions,
    open_question,
    photo_requests,
    rules_step,
    same,
)

log = logging.getLogger(__name__)

CATEGORIES = ("FAULT", "ACCIDENT", "ROUTINE", "NOT_CAR", "QUESTION")
ACTIONS = ("ASK", "ASK_PHOTO", "FINISH")

# "hit the brakes" is pressing a pedal, not a collision.
ACCIDENT_PATTERN = re.compile(
    r"\bhit\b(?!\s+(?:the\s+)?(?:brakes?|accelerator|gas|clutch|pedal))"
    r"|\b(?:crash(?:ed)?|accident|dent(?:ed|s)?|collision|collided|scratch(?:ed|es)?)\b"
    r"|\b(?:broke|broken|cracked|smashed)\b.{0,30}\b(?:bumper|glass|light|windscreen|windshield|mirror)\b"
    r"|\b(?:bumper|glass|windscreen|windshield|mirror)\b.{0,30}\b(?:broke|broken|cracked|smashed)\b"
)
# A customer who mentions their own car is reporting something, even when it is phrased as a question.
OWN_CAR = re.compile(r"\b(?:my|our)\b")
SUMMARY_TEXT = "Thank you. I have enough information. You can book a visit now."
INSPECTION_SUMMARY_TEXT = "Thank you. A technician needs to inspect the car to find out what is needed. You can book an inspection now."
NOT_CAR_TEXT = POLITE_REPLY
# A general question (opening hours, prices, pickup) is answered from the help guides; nothing is diagnosed.
NOT_FOUND_TEXT = "I could not find this in our service information. Please ask a service advisor."
QUESTION_INVITE = "If something is wrong with your car, describe it here and I will help you find out what it is."
# Prices and promised times come from the database and the schedule, never from what a model wrote.
PRICE_PATTERN = re.compile(r"₹|\brs\.?\s*\d|\binr\b|\brupees?\b|रुपय|रुपए", re.IGNORECASE)
DURATION_PATTERN = re.compile(r"\d+\s*(?:minutes?|mins?|hours?|hrs?|days?)\b", re.IGNORECASE)  # only wrong in a closing message


def _clean(value, limit: int = 400) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    return text[:limit] if text and text.lower() != "null" else None


class IntakeNodes:
    """The steps of one problem-chat turn: look, understand, assess, decide and guard."""

    def __init__(self, provider: AIProvider, threshold: float, language: SarvamLanguage, guides=None, answer=None):
        self._search = guides  # question -> passages from the service guides
        self._answer = answer  # (question, language) -> an answer from the help guides, or None when nothing was found
        self._provider = provider
        self._threshold = threshold
        self._language = language

    # ---- look: describe new photos -------------------------------------------------------------------

    def look(self, state: dict) -> dict:
        """Describe the newly attached photos (at most three)."""
        started = time.perf_counter()
        request: IntakeRequest = state["request"]
        seen = []
        for image in request.newImages[:3]:  # cap cost and latency
            try:
                described = self._provider.describe_image(base64.b64decode(image.dataBase64), image.mimeType, load_prompt("vision_prompt"))
            except Exception as exc:  # a photo that cannot be read never stops the chat
                log.warning("vision failed: %s", exc)
                described = None
            if described:
                seen.append(described.strip())
        summary = " ".join(seen) or None
        note = summary or (f"{len(request.newImages)} photo(s) received but not analysed." if request.newImages else "No new photos.")
        return {"photoSummary": summary, "steps": [self._step("Perception", "look", note, started)]}

    # ---- understand: model call 1 --------------------------------------------------------------------

    def understand(self, state: dict) -> dict:
        """Model call 1: classify the message and extract the facts it states."""
        started = time.perf_counter()
        request: IntakeRequest = state["request"]
        faults = {s.fault for s in request.services}
        guides = self._guides(self._customer_text(request))
        reply = self._model("understand", "intake_understand", {
            **self._context(request, state),
            "guides": guides,
            "factsSoFar": self._public_facts(request.facts),
            "services": [{"fault": s.fault, "description": s.description} for s in request.services],
        })
        latest = request.messages[-1].text
        said = self._customer_text(request)
        warning = None
        probabilities: dict[str, float] = {}
        category = None
        facts = dict(request.facts)

        if reply is not None:
            category = reply.get("category") if reply.get("category") in CATEGORIES else None
            raw_facts = reply.get("facts") if isinstance(reply.get("facts"), dict) else {}
            facts.update({k: str(v).strip()[:200] for k, v in raw_facts.items()
                          if k in SLOTS and isinstance(v, (str, int, float)) and str(v).strip() and str(v).strip().lower() != "null"})
            raw = reply.get("probabilities") if isinstance(reply.get("probabilities"), dict) else {}
            probabilities = {k: float(v) for k, v in raw.items() if k in faults and isinstance(v, (int, float))}  # drop invented faults
            warning = _clean(reply.get("safetyWarning"), 300)
        else:
            asked = asked_count(request)
            facts.update(InterviewAgent._rule_facts(latest, facts, first=asked == 0, complaint=request.messages[0].text))

        # A rude or small-talk message is not a car problem, whatever the model thought. On the first message nothing
        # is diagnosed; in the middle of a chat the problem described so far stays, and the open question is repeated.
        rude_answer = False
        if is_off_topic(latest) and not any(text_rules.keyword_matches(latest).values()):
            earlier_text = " ".join(m.text for m in request.messages[:-1] if m.sender == "CUSTOMER")
            if open_question(request) and is_rude(latest) and earlier_text:
                rude_answer, said = True, earlier_text
                category = None if category == "NOT_CAR" else category
            elif not earlier_text:
                category = "NOT_CAR"
        # A general question is answered, not diagnosed. In the middle of a chat the problem so far stays and the open
        # question is asked again after the answer.
        # A question about this car's own papers or past repairs ("is my battery still under warranty?") is answered from
        # them. The model's answer is only trusted when there are papers or repairs on record to answer from.
        question_answer = None
        record_answer = (_clean(reply.get("recordAnswer")) if reply is not None and category == "QUESTION"
                         and (request.documents or request.history) else None)
        if not rude_answer and category != "NOT_CAR" and (record_answer or self._is_question(category, reply, latest)):
            earlier_text = " ".join(m.text for m in request.messages[:-1] if m.sender == "CUSTOMER")
            if open_question(request) and earlier_text:
                question_answer = record_answer or self._answered(latest, request.language)
                said, category = earlier_text, None
            elif OWN_CAR.search(latest.lower()) and not record_answer:
                category = None  # "the ABS light came on in my car" is a problem to look into, not a general question
            else:
                question_answer = record_answer or self._answered(latest, request.language)
                category = "QUESTION"
        if category is None:
            category = "ACCIDENT" if ACCIDENT_PATTERN.search(said.lower()) else "FAULT"
        if not warning and category != "QUESTION":  # backstop on every turn, with or without the model
            backstop = InterviewAgent._rule_warning(said)
            warning = self._translate(backstop, request.language) if backstop else None

        source = self._provider.name if reply is not None else "rules"
        return {
            "category": category, "facts": facts, "safetyWarning": warning, "modelProbabilities": probabilities, "source": source,
            "rudeAnswer": rude_answer, "questionAnswer": question_answer,
            "steps": [self._step("Intake", "understand", f"Read the conversation as {category} ({source}).", started, output={
                "intent": category, "symptoms": self._public_facts(facts), "documents": [g.get("title") for g in guides],
                "probabilities": dict(sorted(probabilities.items(), key=lambda item: item[1], reverse=True)[:3]),
                "rudeAnswer": rude_answer, "questionAnswered": question_answer is not None, "answeredFromRecords": record_answer is not None,
                "carDocuments": len(request.documents), "safetyWarning": warning,
            })],
        }

    @staticmethod
    def _is_question(category: str | None, reply: dict | None, latest: str) -> bool:
        """The model's reading when there is one; otherwise a message that asks for information and names no symptom."""
        if reply is not None:
            return category == "QUESTION"
        return asks_for_information(latest) and not any(text_rules.keyword_matches(latest).values())

    def _answered(self, question: str, language: str) -> str:
        """The help-guide answer, or a plain note to ask an advisor. Never an error."""
        found = None
        if self._answer:
            try:
                found = self._answer(question, language)
            except Exception as exc:
                log.warning("question answer failed: %s", exc)
        return found or self._translate(NOT_FOUND_TEXT, language)

    def _guides(self, question: str) -> list[dict]:
        """Passages that help judge the problem. The chat never depends on them."""
        if not self._search:
            return []
        try:
            return self._search(question)
        except Exception as exc:
            log.warning("guide search failed: %s", exc)
            return []

    # ---- assess: code only ---------------------------------------------------------------------------

    def assess(self, state: dict) -> dict:
        """Rank the likely faults in code; no diagnosis for questions or messages not about the car."""
        started = time.perf_counter()
        request: IntakeRequest = state["request"]
        category = state["category"]
        if category in ("NOT_CAR", "QUESTION"):
            note = "A general question: answered, no diagnosis." if category == "QUESTION" else "Not about the car: no diagnosis."
            return {"diagnosis": None, "needsInspection": False, "profile": None,
                    "steps": [self._step("Diagnosis", "assess", note, started)]}

        evidence = " ".join(filter(None, [self._customer_text(request), *request.photoNotes, state.get("photoSummary")]))
        ranked = [] if category == "ACCIDENT" else self._rank(evidence, request, state.get("modelProbabilities") or {})
        if not ranked or ranked[0][0] == INSPECTION_FAULT:
            diagnosis = self._inspection(state)
            return {"diagnosis": diagnosis, "needsInspection": True, "profile": None,
                    "steps": [self._step("Diagnosis", "assess", "Needs a technician to inspect the car.", started, output={
                        "fault": diagnosis.fault, "confidence": 0.0, "service": diagnosis.serviceType, "needsInspection": True})]}

        fault, class_probability = ranked[0]
        option = next(s for s in request.services if s.fault == fault)
        profile = self._profile(option)
        summary = state.get("photoSummary")
        if summary and text_rules.keyword_matches(summary).get(fault, 0) > 0:
            class_probability = min(0.99, class_probability + VISION_AGREEMENT_BONUS)

        agreement = retrieval.retrieval_agreement(evidence, fault, request.historicalRepairs)
        breakdown = confidence.score(class_probability, agreement, confidence.NO_PART_SIGNAL)
        diagnosis = DiagnosisResult(
            fault=fault, serviceType=option.serviceType, skill=option.skill, bayKind=option.bayKind, severity=option.severity,
            confidence=breakdown.calibrated, confidenceBreakdown=breakdown, estimatedMinutes=option.durationMin,
            estimatedCostInr=option.laborInr,  # the starting price: parts are the technician's decision
            followUpQuestion=None, context=state["facts"], safetyWarning=state.get("safetyWarning"),
            requiresApproval=option.safetyCritical or breakdown.calibrated < self._threshold or bool(state.get("safetyWarning")),
            explanation=DiagnosisAgent._explain(fault, agreement, bool(summary)),
            alternatives=[{"fault": f, "probability": round(p, 3)} for f, p in ranked[1:3]],
            visionSummary=summary, source=state["source"],
        )
        return {"diagnosis": diagnosis, "needsInspection": False, "profile": profile, "steps": [self._step(
            "Diagnosis", "assess", f"{fault} at {breakdown.calibrated:.0%} confidence.", started,
            output={"fault": fault, "confidence": breakdown.calibrated, "service": option.serviceType, "needsInspection": False,
                    "alternatives": diagnosis.alternatives})]}

    @staticmethod
    def _rank(evidence: str, request: IntakeRequest, model: dict[str, float]) -> list[tuple[str, float]]:
        """The model's opinion blended with the keyword rules, over the services on offer only."""
        rules = dict(text_rules.classify(evidence))
        scores = {}
        for service in request.services:
            by_rules = rules.get(service.fault, 0.0)
            scores[service.fault] = LLM_WEIGHT * model.get(service.fault, 0.0) + (1 - LLM_WEIGHT) * by_rules if model else by_rules
        return sorted(((f, p) for f, p in scores.items() if p > 0), key=lambda item: item[1], reverse=True)

    @staticmethod
    def _profile(option: ServiceOption) -> FaultProfile:
        """Everything that is booked or charged comes from the database service; only the backup question is built in."""
        known = FAULTS_BY_NAME.get(option.fault)
        return FaultProfile(option.fault, option.serviceType, option.skill, option.bayKind, option.partCode or "",
                            option.durationMin, option.laborInr, option.severity, known.keywords if known else (),
                            known.follow_up_question if known else "", option.safetyCritical)

    def _inspection(self, state: dict) -> DiagnosisResult:
        request: IntakeRequest = state["request"]
        option = next((s for s in request.services if s.fault == INSPECTION_FAULT), None) or ServiceOption(
            fault=INSPECTION_FAULT, serviceType="Inspection", skill="GENERAL", bayKind="GENERAL", severity="MEDIUM",
            durationMin=60, laborInr=0)
        return DiagnosisResult(
            fault=INSPECTION_FAULT, serviceType=option.serviceType, skill=option.skill, bayKind=option.bayKind,
            severity=option.severity, confidence=0.0,
            confidenceBreakdown=ConfidenceBreakdown(classProbability=0, retrievalAgreement=0, partFit=0, raw=0, calibrated=0),
            estimatedMinutes=option.durationMin, estimatedCostInr=0, followUpQuestion=None, context=state["facts"],
            safetyWarning=state.get("safetyWarning"), requiresApproval=bool(state.get("safetyWarning")),
            explanation="A technician needs to inspect the car to find out what is needed. The cost is confirmed after the inspection.",
            alternatives=[], visionSummary=state.get("photoSummary"), source=state["source"],
        )

    # ---- decide: model call 2 ------------------------------------------------------------------------

    def decide(self, state: dict) -> dict:
        """Model call 2: choose the next action (question, photo request or finish) and its wording."""
        started = time.perf_counter()
        request: IntakeRequest = state["request"]
        diagnosis = state.get("diagnosis")
        likely = [] if not diagnosis else [diagnosis.fault, *(a["fault"] for a in diagnosis.alternatives)]
        reply = None
        # A question is answered by the guard; there is no interview step to plan.
        if state.get("questionAnswer"):
            return {"action": None, "reply": None, "source": state["source"], "modelDecided": False,
                    "steps": [self._step("Intake", "decide", "A general question: no interview step.", started)]}
        if state["source"] != "rules":  # if reading the conversation already failed, do not wait for a second failure
            reply = self._model("decide", "intake_decide", {
                **self._context(request, state),
                "facts": self._public_facts(state["facts"]), "category": state["category"], "likelyProblems": likely,
                "needsInspection": state["needsInspection"],
                "confidence": round(diagnosis.confidence, 2) if diagnosis else 0.0,
                "history": [{"fault": h.fault, "summary": h.summary, "when": h.performedAt} for h in request.history[:6]],
                "pastComplaints": [{"text": c.text, "when": c.when} for c in request.pastComplaints[:5]],
                "questionsAsked": asked_count(request), "photoRequestsMade": photo_requests(request),
                "photosReceived": len(request.newImages) + len(request.photoNotes),
            })
        action = reply.get("action") if reply and reply.get("action") in ACTIONS else None
        text = _clean(reply.get("reply")) if reply else None
        source = state["source"] if reply is not None else "rules"
        summary = f"Chose {action or 'no valid action'} ({source})."
        return {"action": action, "reply": text, "source": source, "modelDecided": reply is not None,
                "steps": [self._step("Intake", "decide", summary, started)]}

    # ---- guard: code has the last word ---------------------------------------------------------------

    def guard(self, state: dict) -> dict:
        """Apply the chat rules to the chosen action; code has the last word over the model."""
        started = time.perf_counter()
        request: IntakeRequest = state["request"]
        facts = dict(state["facts"])
        asked = asked_count(request)
        action, reply = state.get("action"), state.get("reply")
        if reply and (PRICE_PATTERN.search(reply) or (action == "FINISH" and DURATION_PATTERN.search(reply))):
            reply = None

        if state.get("rudeAnswer"):
            pending = open_question(request)
            action = "ASK_PHOTO" if pending.kind == "PHOTO_REQUEST" else "ASK"
            reply = f"{self._translate(POLITE_REPLY, request.language)} {pending.text}"
        elif state["category"] == "QUESTION":
            action, reply = "FINISH", f"{state['questionAnswer']} {self._translate(QUESTION_INVITE, request.language)}"
        elif state.get("questionAnswer"):
            pending = open_question(request)
            action = "ASK_PHOTO" if pending.kind == "PHOTO_REQUEST" else "ASK"
            reply = f"{state['questionAnswer']} {pending.text}"
        elif state["category"] == "NOT_CAR":
            action, reply = "FINISH", reply or self._translate(NOT_CAR_TEXT, request.language)
        else:
            minimum = minimum_questions(state)
            if not state["modelDecided"]:
                action, reply, facts = rules_step(state, facts, asked, minimum, self._translate)
            closing = INSPECTION_SUMMARY_TEXT if state["needsInspection"] else SUMMARY_TEXT
            if asked >= MAX_QUESTIONS:
                if action != "FINISH":
                    reply = None  # what the model wrote was another question
                action = "FINISH"
            elif state["modelDecided"]:
                earlier = {same(m.text) for m in request.messages if m.sender == "ASSISTANT"}
                too_early = action == "FINISH" and asked < minimum
                third_photo = action == "ASK_PHOTO" and photo_requests(request) >= MAX_PHOTO_REQUESTS
                unusable = action is None or (action != "FINISH" and (not reply or same(reply) in earlier))
                if too_early or third_photo or unusable:
                    action, reply, facts = backup_question(state, facts, self._translate)
            # Stop when answers no longer change the likely problem: more questions would only tire the customer.
            likely = state.get("diagnosis")
            seen = [*facts.get("_seen", []), likely.fault if likely else None][-4:]
            facts["_seen"] = seen
            steady = asked >= MIN_QUESTIONS and len(seen) >= 3 and seen[-1] and len(set(seen[-3:])) == 1
            if steady and action != "FINISH":
                action, reply = "FINISH", None
            if action == "FINISH" and not reply:
                reply = self._translate(closing, request.language)

        diagnosis = state.get("diagnosis")
        if diagnosis:
            diagnosis = diagnosis.model_copy(update={"context": facts, "followUpQuestion": reply if action != "FINISH" else None})
        return {"action": action, "reply": reply, "facts": facts, "diagnosis": diagnosis,
                "steps": [self._step("Intake", "guard", f"{action} after {asked} question(s).", started, output={
                    "action": action, "questionsAsked": asked, "question": reply if action != "FINISH" else None,
                    "minimumQuestions": None if state["category"] in ("NOT_CAR", "QUESTION") else minimum_questions(state)})]}

    # ---- helpers -------------------------------------------------------------------------------------

    def _model(self, step: str, prompt: str, payload: dict) -> dict | None:
        if not self._provider.available:
            return None
        try:
            reply = self._provider.generate_json(load_prompt(prompt), json.dumps({"step": step, **payload}, ensure_ascii=False))
        except Exception as exc:  # a provider must never break the chat
            log.warning("intake %s model failed: %s", step, exc)
            return None
        return reply if isinstance(reply, dict) else None

    @staticmethod
    def _context(request: IntakeRequest, state: dict) -> dict:
        vehicle = request.vehicle
        return {
            "replyLanguage": LANGUAGE_NAME.get(request.language, "English"),
            "vehicle": {"make": vehicle.make, "model": vehicle.model, "year": vehicle.year, "mileageKm": vehicle.odometerKm},
            "conversation": [{"sender": m.sender, "kind": m.kind, "text": m.text} for m in request.messages[-24:]],
            "photoDescriptions": [*request.photoNotes, *filter(None, [state.get("photoSummary")])],
            "carDocuments": [{"type": d.type, "title": d.title, "when": d.when, "text": d.text[:1500]} for d in request.documents[:4]],
        }

    @staticmethod
    def _public_facts(facts: dict) -> dict:
        return {k: v for k, v in facts.items() if not k.startswith("_")}

    @staticmethod
    def _customer_text(request: IntakeRequest) -> str:
        return " ".join(m.text for m in request.messages if m.sender == "CUSTOMER")

    def _translate(self, text: str, language: str) -> str:
        return self._language.translate(text, "en", language) or text

    @staticmethod
    def _step(agent: str, step: str, summary: str, started: float, output: dict | None = None) -> LogStep:
        return LogStep(agent=agent, step=step, summary=summary, durationMs=int((time.perf_counter() - started) * 1000), output=output)
