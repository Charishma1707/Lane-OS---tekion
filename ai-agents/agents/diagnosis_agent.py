"""Diagnosis Agent: complaint text (+ photos) -> likely fault, service, starting price, confidence and a follow-up.

It never predicts replacement parts: a technician decides those after looking at the car.

Two independent opinions are combined: the LLM (if configured) and a keyword classifier. Disagreement
lowers confidence, which is what triggers the follow-up question instead of a risky guess.
"""
import base64
import logging

from agents.interview_agent import InterviewAgent
from models.diagnosis import DiagnoseRequest, DiagnosisResult
from models.service_catalog import FAULT_CATALOG, FAULTS_BY_NAME
from prompts import load_prompt
from providers.ai_provider import AIProvider
from tools import confidence, retrieval, text_rules

log = logging.getLogger(__name__)
LLM_WEIGHT = 0.6  # LLM vs keyword rules when both are available
VISION_AGREEMENT_BONUS = 0.08  # photo evidence that points at the same fault as the text


class DiagnosisAgent:
    """Combines the model's opinion and the keyword classifier into one calibrated diagnosis."""

    def __init__(self, provider: AIProvider, threshold: float):
        self._provider = provider
        self._threshold = threshold
        self._interview = InterviewAgent(provider)

    def run(self, request: DiagnoseRequest) -> DiagnosisResult:
        """Diagnose one complaint: classify, score confidence, and add the interview's next question if needed."""
        vision_summary = self._describe_images(request)
        evidence = " ".join(filter(None, [request.complaintText, request.previousAnswer, vision_summary]))

        probabilities, source = self._classify(evidence, request)
        ranked = sorted(probabilities.items(), key=lambda item: item[1], reverse=True)
        fault, class_probability = ranked[0]
        profile = FAULTS_BY_NAME[fault]

        if vision_summary and text_rules.keyword_matches(vision_summary).get(fault, 0) > 0:
            class_probability = min(0.99, class_probability + VISION_AGREEMENT_BONUS)

        agreement = retrieval.retrieval_agreement(evidence, fault, request.historicalRepairs)
        breakdown = confidence.score(class_probability, agreement, confidence.NO_PART_SIGNAL)
        final_confidence = breakdown.calibrated
        interview = self._interview.run(request, profile, [f for f, _ in ranked[1:3]], final_confidence, self._threshold)

        return DiagnosisResult(
            fault=fault, serviceType=profile.service_type, skill=profile.skill, bayKind=profile.bay_kind,
            severity=profile.severity, confidence=final_confidence, confidenceBreakdown=breakdown,
            estimatedMinutes=profile.minutes,
            estimatedCostInr=profile.labor_inr,
            followUpQuestion=interview.question, context=interview.facts, safetyWarning=interview.safety_warning,
            requiresApproval=profile.safety_critical or final_confidence < self._threshold or bool(interview.safety_warning),
            explanation=self._explain(fault, agreement, bool(vision_summary)),
            alternatives=[{"fault": f, "probability": round(p, 3)} for f, p in ranked[1:3]],
            visionSummary=vision_summary, source=source,
        )

    # ---- steps -----------------------------------------------------------------------------------

    def _describe_images(self, request: DiagnoseRequest) -> str | None:
        if not request.images:
            return None
        prompt = load_prompt("vision_prompt")
        summaries = []
        for image in request.images[:3]:  # cap cost and latency
            described = self._provider.describe_image(base64.b64decode(image.dataBase64), image.mimeType, prompt)
            if described:
                summaries.append(described.strip())
        return " ".join(summaries) or None

    def _classify(self, evidence: str, request: DiagnoseRequest) -> tuple[dict[str, float], str]:
        rule_probs = dict(text_rules.classify(evidence))
        llm_probs = self._llm_probabilities(evidence, request)
        if not llm_probs:
            return rule_probs, "rules"
        combined = {
            profile.fault: LLM_WEIGHT * llm_probs.get(profile.fault, 0.0) + (1 - LLM_WEIGHT) * rule_probs.get(profile.fault, 0.0)
            for profile in FAULT_CATALOG
        }
        return combined, self._provider.name

    def _llm_probabilities(self, evidence: str, request: DiagnoseRequest) -> dict[str, float] | None:
        if not self._provider.available:
            return None
        faults = ", ".join(f.fault for f in FAULT_CATALOG)
        vehicle = request.vehicle
        user = (f"Allowed faults: {faults}\nVehicle: {vehicle.make} {vehicle.model} {vehicle.year or ''}\n"
                f"Evidence: {evidence}")
        try:
            reply = self._provider.generate_json(load_prompt("diagnosis_system"), user)
        except Exception as exc:  # a provider must never break a diagnosis
            log.warning("diagnosis model failed: %s", exc)
            return None
        raw = (reply or {}).get("probabilities")
        if not isinstance(raw, dict):
            return None
        cleaned = {k: float(v) for k, v in raw.items() if k in FAULTS_BY_NAME and isinstance(v, (int, float))}  # drop invented faults
        return cleaned or None

    @staticmethod
    def _explain(fault: str, agreement: float, has_photo: bool) -> str:
        photo = "your photo and description" if has_photo else "your description"
        if agreement >= 0.8:
            history = " It closely matches similar past repairs."
        elif agreement >= 0.2:
            history = " It partly matches similar past repairs."
        else:  # say nothing rather than claim a match the numbers below it contradict
            history = ""
        return (f"{fault} is the most likely cause based on {photo}.{history} "
                "A technician checks the car and decides whether any parts are needed.")
