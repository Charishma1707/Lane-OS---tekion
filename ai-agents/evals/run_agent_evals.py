"""Live evaluation of the agent pipelines with Gemini. Needs GEMINI_API_KEY in ai-agents/.env (about 80 to 120 calls).

    cd ai-agents
    .venv\\Scripts\\python -m evals.run_agent_evals

`run_evals.py` stays the instant offline check; this one runs the real LangGraph graphs end to end.

  1. Routing: the first customer message through the intake graph (workflows/intake_graph.py) must be read as the
     right kind (problem, accident, routine service, general question, not about the car), with a valid next step,
     a safety warning when the brakes have failed, and no diagnosis for questions or small talk. The assistant's
     entry point (rag/assistant.py) must send booking and status messages to the right page.
  2. End to end: a whole problem chat (scripted customer answers, a paper for the car in the request) until the
     chat finishes, then the right fault and the database service for it, the paper read as the right kind with
     values that are in its text (agents/document_checker.py), and a booking from the Supervisor graph
     (workflows/supervisor_graph.py) whose technician has the skill, bay fits, start is not before the request,
     and that clashes with no other job.
  3. Groundedness: knowledge-base answers (rag/service.py) graded by a second Gemini call that sees only the
     passages the answer was given, and lists any claim, step or price that the passages do not support.
  4. Multi-turn: assistant chats from evals/conversations.py, a symptom then "what may be the problem", "can I still
     drive", "how long is the fix". Fails on any source or suggestion from another car system, a follow-up searched
     without its subject, or missing or repeated safety advice.

    .venv\\Scripts\\python -m evals.run_agent_evals --multi-turn    only section 4 (about 4 minutes)

The report is printed to the screen. A language model can
answer differently on each run.
"""
import json
import os
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)  # settings read ai-agents/.env

from agents.document_checker import DocumentChecker  # noqa: E402
from agents.router_agent import RouterAgent  # noqa: E402
from evals.conversations import THREADS, run_thread  # noqa: E402
from evals.workshop import build_demo_snapshot  # noqa: E402
from models.diagnosis import VehicleInfo  # noqa: E402
from models.intake import CarDocument, IntakeMessage, IntakeRequest, ServiceOption  # noqa: E402
from models.service_catalog import FAULT_CATALOG, FAULTS_BY_NAME  # noqa: E402
from models.twin import JobState, TechnicianState  # noqa: E402
from models.workflow import BookingRequest, CustomerInfo  # noqa: E402
from providers.gemini_provider import GeminiProvider  # noqa: E402
from providers.sarvam_language import SarvamLanguage  # noqa: E402
from rag.assistant import Assistant  # noqa: E402
from rag.service import RagService  # noqa: E402
from tools.scheduler.solver import bay_fits  # noqa: E402
from utils.config import Settings, get_settings  # noqa: E402
from workflows.intake_graph import run_intake  # noqa: E402
from workflows.supervisor_graph import SupervisorWorkflow  # noqa: E402

MAX_TURNS = 8
VEHICLE = VehicleInfo(make="Toyota", model="Innova Crysta", year=2021, odometerKm=48200)
PLATE = "MH12AB4821"
SERVICES = [
    ServiceOption(fault=f.fault, serviceType=f.service_type, skill=f.skill, bayKind=f.bay_kind, severity=f.severity,
                  durationMin=f.minutes, laborInr=f.labor_inr, partCode=f.part_code, safetyCritical=f.safety_critical)
    for f in FAULT_CATALOG
] + [ServiceOption(fault="Needs inspection", serviceType="Inspection", skill="GENERAL", bayKind="GENERAL",
                   severity="MEDIUM", durationMin=60, laborInr=0)]
NO_TRANSLATION = SarvamLanguage(Settings(sarvam_api_key=""))  # English only: translation is not what is measured here


# ---------- scenarios ----------

# (first customer message, expected category, a safety warning is expected)
INTAKE_ROUTING = [
    ("My brakes squeal when I stop", "FAULT", False),
    ("The AC is blowing warm air even on full", "FAULT", False),
    ("Car won't start in the morning, it just clicks", "FAULT", False),
    ("My brakes are not working at all, the pedal goes to the floor", "FAULT", True),
    ("Someone reversed into my car in the parking lot and dented the bumper", "ACCIDENT", False),
    ("I want to book my periodic service", "ROUTINE", False),
    ("What are your opening hours?", "QUESTION", False),
    ("Do you offer pickup and drop?", "QUESTION", False),
    ("You are stupid", "NOT_CAR", False),
    ("Hello", "NOT_CAR", False),
]

# (message, expected assistant intent)
ASSISTANT_ROUTING = [
    ("When will my car be ready?", "STATUS"),
    ("Please move my service visit to Friday", "BOOKING"),
    ("How often should the engine oil be changed?", "QUESTION"),
]


@dataclass
class ChatScenario:
    name: str
    opening: str
    answers: list[str]
    expected_fault: str
    document_kind: str  # the kind the paper must be read as
    document: str
    expected_fields: dict  # values the checker must pick out of the paper


CHATS = [
    ChatScenario(
        "Brake noise", "There is a squealing noise from the front wheels when I brake",
        ["Yes, only when I press the brake pedal", "It started about two weeks ago", "No warning lights on the dashboard",
         "The pedal feels normal, maybe slightly longer to stop", "No, nothing else is wrong", "Mostly in city traffic",
         "No recent work on the brakes"],
        "Brake Pad Wear", "INVOICE",
        f"SAI MOTORS, PUNE. TAX INVOICE No. SM-20931 Date 14/03/2025. Vehicle {PLATE} Toyota Innova Crysta. "
        "Odometer 41,300 km. Work done: Periodic service, engine oil and oil filter replaced. "
        "Labour Rs 1,200. Parts Rs 3,450. GST 18%. Grand total Rs 5,487.",
        {"registrationNo": PLATE, "amountInr": 5487},
    ),
    ChatScenario(
        "Battery", "My car won't start in the morning, it only makes a clicking sound",
        ["It cranks very slowly and then clicks", "Since last week, mostly on cold mornings",
         "The dashboard lights dim when I try to start", "The battery is about four years old",
         "A jump start works", "No other problems", "No warning lights while driving"],
        "Battery Failure", "WARRANTY",
        f"TOYOTA KIRLOSKAR MOTOR. NEW VEHICLE WARRANTY CERTIFICATE. Vehicle {PLATE} Innova Crysta. "
        "Date of delivery 11/01/2024. Warranty valid for 3 years or 1,00,000 km, whichever is earlier. "
        "Warranty expiry 11/01/2027.",
        {"registrationNo": PLATE, "warrantyUntil": "2027-01-11"},
    ),
    ChatScenario(
        "AC not cooling", "The AC is not cooling, it blows warm air from the vents",
        ["It is weak at all fan speeds", "It started gradually over the last month", "The compressor seems to click on",
         "No unusual smell", "No water leaking inside the cabin", "No other problems", "It was serviced a year ago"],
        "AC Cooling Loss", "SERVICE_REPORT",
        f"SERVICE REPORT. Job card JC-7781. Vehicle {PLATE} Toyota Innova Crysta, odometer 45,900 km. "
        "Technician findings: AC cooling weak, low refrigerant pressure observed, no visible leak. "
        "Recommendation: AC gas top-up and leak test at next visit. Report date 02/09/2025.",
        {"registrationNo": PLATE, "date": "2025-09-02"},
    ),
]

GROUNDING_QUESTIONS = [
    "How often should the engine oil be changed?",
    "What does the ABS warning light mean?",
    "Do you offer pickup and drop?",
    "What should I do if the engine overheats?",
    "How often should wheel alignment be done?",
    "What is covered under the warranty?",
    "When should the battery be replaced?",
    "What should I check if the brakes make a noise?",
]

GRADER_PROMPT = """You check whether an answer is supported by the passages it was written from.
Use ONLY the passages. A claim, number, price, interval or repair step that is not stated in the passages is unsupported,
even if it is true in general. Saying "ask a service advisor" is allowed.
Reply as JSON: {"grounded": true or false, "unsupported": ["each unsupported claim, quoted or paraphrased briefly"]}"""


# ---------- helpers ----------

@dataclass
class Tally:
    passed: int = 0
    total: int = 0
    notes: list[str] = field(default_factory=list)

    def add(self, ok: bool, note: str) -> None:
        self.total += 1
        self.passed += ok
        if not ok:
            self.notes.append(note)


MIN_GAP_SECONDS = 4.5  # the free Gemini tier allows about 15 calls a minute; faster runs fail and fall back to rules


class Calls:
    """Counts Gemini calls, their time and failures, and spaces them out to stay under the per-minute limit."""

    def __init__(self, provider: GeminiProvider):
        self.provider, self.count, self.failed, self.seconds = provider, 0, 0, 0.0
        self._last = 0.0
        original = provider.generate_json

        def counted(system, user):
            wait = MIN_GAP_SECONDS - (time.perf_counter() - self._last)
            if wait > 0:
                time.sleep(wait)
            started = time.perf_counter()
            result = None
            try:
                result = original(system, user)
                return result
            finally:
                self._last = time.perf_counter()
                self.count += 1
                self.failed += result is None
                self.seconds += self._last - started

        provider.generate_json = counted  # type: ignore[method-assign]


def say(text: str) -> IntakeMessage:
    return IntakeMessage(sender="CUSTOMER", kind="TEXT", text=text)


# ---------- 1. routing ----------

def check_routing(provider, rag, assistant, threshold) -> Tally:
    tally = Tally()
    guides, answer = guide_functions(rag, assistant)
    for message, expected, wants_warning in INTAKE_ROUTING:
        result = run_intake(IntakeRequest(vehicle=VEHICLE, messages=[say(message)], services=SERVICES),
                            provider, threshold, NO_TRANSLATION, guides, answer)
        problems = []
        if result.category != expected:
            problems.append(f"read as {result.category}")
        if result.action not in ("ASK", "ASK_PHOTO", "FINISH") or not result.reply:
            problems.append(f"no usable next step ({result.action})")
        if wants_warning and not result.safetyWarning:
            problems.append("no safety warning")
        if expected in ("QUESTION", "NOT_CAR") and result.diagnosis is not None:
            problems.append("diagnosed a message that is not a problem")
        tally.add(not problems, f"Chat: \"{message}\" expected {expected}: {', '.join(problems)}")
    for message, expected in ASSISTANT_ROUTING:
        got = assistant.ask(message, "en", input_is_english=True)["intent"]
        tally.add(got == expected, f"Assistant: \"{message}\" expected {expected}, got {got}")
    return tally


def guide_functions(rag, assistant):
    def guides(question):
        return [{"title": h["title"], "text": h["snippet"]} for h in rag.search(question, k=3)["hits"]]

    def answer(question, reply_language):
        return assistant.answer(question, reply_language)

    return guides, answer


# ---------- 2. end to end ----------

def eval_workshop():
    """The test workshop has no AC technician, so an AC repair could never be booked there. Add one."""
    snapshot = build_demo_snapshot()
    snapshot.technicians.append(TechnicianState(id="tech-ac", name="Imran Shaikh", skills=["AC", "GENERAL"]))
    return snapshot


def check_booking(response, job: JobState, snapshot, preferred: int) -> tuple[bool, str]:
    """The booking must respect every rule the scheduler promises, checked here independently of the solver."""
    decision = response.decision
    if response.status not in ("COMPLETED", "AWAITING_APPROVAL") or not decision or not decision.primary:
        return False, f"no booking ({response.status}{': ' + response.error if response.error else ''})"
    slot = decision.primary.after
    techs = {t.id: t for t in snapshot.technicians}
    bays = {b.id: b for b in snapshot.bays}
    tech, bay = techs.get(slot.techId), bays.get(slot.bayId)
    problems = []
    if not tech or job.skill not in tech.skills:
        problems.append(f"technician {slot.techId} lacks {job.skill}")
    elif not (tech.shiftStartMin <= slot.startMin and slot.endMin <= tech.shiftEndMin):
        problems.append("outside the technician's shift")
    if not bay or not bay_fits(job.bayKind, bay.kind):
        problems.append(f"bay {slot.bayId} does not fit {job.bayKind}")
    if slot.startMin < preferred:
        problems.append("starts before the requested time")
    if slot.endMin - slot.startMin != job.durationMin:
        problems.append("wrong length")
    final = {j.appointmentId: (j.techId, j.bayId, j.startMin, j.endMin) for j in snapshot.jobs if j.startMin is not None}
    for change in decision.changes:
        a = change.after
        final[change.appointmentId] = (a.techId, a.bayId, a.startMin, a.endMin)
    for other, (t, b, s, e) in final.items():
        if other != job.appointmentId and (t == slot.techId or b == slot.bayId) and s < slot.endMin and slot.startMin < e:
            problems.append(f"clashes with {other}")
    clock = f"{slot.startMin // 60:02d}:{slot.startMin % 60:02d}"
    if problems:
        return False, "; ".join(problems)
    return True, f"{tech.name}, bay {bay.code}, {clock} ({response.status.lower().replace('_', ' ')})"

def run_chat(scenario: ChatScenario, provider, rag, assistant, threshold):
    guides, answer = guide_functions(rag, assistant)
    documents = [CarDocument(type=scenario.document_kind, title="Customer paper", text=scenario.document)]
    messages, facts, answers = [say(scenario.opening)], {}, iter(scenario.answers)
    for turn in range(1, MAX_TURNS + 1):
        result = run_intake(IntakeRequest(vehicle=VEHICLE, messages=messages, facts=facts, services=SERVICES,
                                          documents=documents), provider, threshold, NO_TRANSLATION, guides, answer)
        if result.diagnosis is not None:
            facts = result.diagnosis.context or facts
        if result.action == "FINISH":
            return result, turn
        kind = "PHOTO_REQUEST" if result.action == "ASK_PHOTO" else "QUESTION"
        messages.append(IntakeMessage(sender="ASSISTANT", kind=kind, text=result.reply or ""))
        reply = "I cannot take a photo right now" if result.action == "ASK_PHOTO" else next(answers, "I am not sure")
        messages.append(say(reply))
    return result, MAX_TURNS


def check_end_to_end(provider, rag, assistant, threshold) -> tuple[Tally, list[str]]:
    tally, rows = Tally(), []
    workflow, checker = SupervisorWorkflow(get_settings()), DocumentChecker(provider)
    for scenario in CHATS:
        problems = []
        result, turns = run_chat(scenario, provider, rag, assistant, threshold)
        diagnosis = result.diagnosis
        if result.action != "FINISH":
            problems.append(f"chat did not finish in {MAX_TURNS} turns")
        if diagnosis is None or diagnosis.fault != scenario.expected_fault:
            problems.append(f"fault {diagnosis.fault if diagnosis else 'none'}")
        elif diagnosis.serviceType != FAULTS_BY_NAME[scenario.expected_fault].service_type:
            problems.append(f"service {diagnosis.serviceType} is not the database service")

        paper = checker.check(scenario.document)
        kind = paper["kinds"][0] if paper["kinds"] else "none"
        if kind != scenario.document_kind:
            problems.append(f"paper read as {kind}")
        wrong = {k: paper["fields"].get(k) for k, v in scenario.expected_fields.items() if paper["fields"].get(k) != v}
        if wrong:
            problems.append(f"paper values wrong or missing: {wrong}")

        booking_ok, booking_note = False, "no booking (no diagnosis)"
        if diagnosis is not None:
            profile = FAULTS_BY_NAME.get(diagnosis.fault)
            if profile:
                snapshot = eval_workshop()
                job = JobState(appointmentId=f"eval-{scenario.name}", label=profile.service_type, customerName="Eval Customer",
                               vehicleLabel="Toyota Innova Crysta", skill=profile.skill, bayKind=profile.bay_kind,
                               durationMin=profile.minutes, severity=profile.severity)
                preferred = 13 * 60
                response = workflow.run_booking(BookingRequest(job=job, preferredStartMin=preferred, snapshot=snapshot,
                                                               customer=CustomerInfo(name="Eval Customer")))
                booking_ok, booking_note = check_booking(response, job, snapshot, preferred)
        if not booking_ok:
            problems.append(booking_note)

        rows.append(f"| {scenario.name} | {turns} | {diagnosis.fault if diagnosis else 'none'} | {kind} | {booking_note} |")
        tally.add(not problems, f"{scenario.name}: {', '.join(problems)}")
    return tally, rows


# ---------- 3. groundedness ----------

def check_grounding(provider, rag) -> tuple[Tally, int]:
    tally, not_answered = Tally(), 0
    for question in GROUNDING_QUESTIONS:
        hits = rag.search(question)["hits"]
        result = rag.ask(question)
        if result["mode"] != "llm":
            not_answered += 1  # no written answer: the customer is sent to an advisor, nothing to grade
            continue
        passages = "\n\n".join(f"[{h['n']}] {h['snippet']}" for h in hits)
        verdict = provider.generate_json(GRADER_PROMPT, f"Passages:\n{passages}\n\nAnswer:\n{result['answer']}") or {}
        unsupported = [str(u) for u in verdict.get("unsupported") or []]
        grounded = verdict.get("grounded") is True and not unsupported
        tally.add(grounded, f"\"{question}\": {'; '.join(unsupported) or 'grader gave no verdict'}")
    return tally, not_answered


# ---------- 4. multi-turn ----------

def check_multi_turn(assistant) -> tuple[Tally, list[str]]:
    """Every turn of every chat is one case. Rows show what each follow-up was searched as and what it cited."""
    tally, rows = Tally(), []
    for thread in THREADS:
        for i, (message, reply, problems) in enumerate(run_thread(assistant, thread)):
            tally.add(not problems, f"{thread.name}, \"{message}\": {'; '.join(problems)}")
            sources = ", ".join(sorted({c["title"] for c in reply["citations"]})) or "none"
            searched = "" if i == 0 else reply.get("searchedFor", "")
            rows.append(f"| {thread.name} | {message} | {reply['intent']} | {searched} | {sources} | "
                        f"{'yes' if not problems else 'no'} |")
    return tally, rows


def multi_turn_lines(tally: Tally, rows: list[str]) -> list[str]:
    return [
        "## Multi-turn chats",
        "",
        "A symptom, then three follow-ups that name nothing. Each turn fails on a source or suggestion from another car",
        "system, a follow-up searched without its subject, or missing or repeated safety advice.",
        "",
        "| Chat | Message | Read as | Searched as | Sources | Passed |",
        "|---|---|---|---|---|---|",
        *rows,
        "",
    ]


def main_multi_turn() -> None:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise SystemExit("GEMINI_API_KEY is not set in ai-agents/.env")
    provider = GeminiProvider(settings.gemini_api_key, settings.gemini_model, settings.ai_timeout_seconds)
    calls = Calls(provider)
    rag = RagService(settings, provider)
    rag.ensure_ready()
    tally, rows = check_multi_turn(Assistant(rag, NO_TRANSLATION, RouterAgent(provider)))
    lines = [
        "# LaneOS multi-turn evaluation (live, with Gemini)",
        "",
        f"Produced by `python -m evals.run_agent_evals --multi-turn` in `ai-agents/` with `{settings.gemini_model}`.",
        f"Turns passed: **{pct(tally)}**. Gemini calls: {calls.count}, failed or unusable: {calls.failed}.",
        "",
        *multi_turn_lines(tally, rows),
        "## Failures",
        "",
        *([f"- {n}" for n in tally.notes] or ["None in this run."]),
        "",
    ]
    report = "\n".join(lines)
    print(report)


# ---------- report ----------

def pct(t: Tally) -> str:
    return f"{100 * t.passed / t.total:.0f}% ({t.passed} of {t.total})" if t.total else "n/a"


def main() -> None:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise SystemExit("GEMINI_API_KEY is not set in ai-agents/.env")
    provider = GeminiProvider(settings.gemini_api_key, settings.gemini_model, settings.ai_timeout_seconds)
    calls = Calls(provider)
    rag = RagService(settings, provider)
    rag.ensure_ready()
    assistant = Assistant(rag, NO_TRANSLATION, RouterAgent(provider))
    threshold = settings.confidence_threshold
    started = time.perf_counter()

    routing = check_routing(provider, rag, assistant, threshold)
    e2e, rows = check_end_to_end(provider, rag, assistant, threshold)
    grounding, unanswered = check_grounding(provider, rag)
    multi, multi_rows = check_multi_turn(assistant)
    minutes = (time.perf_counter() - started) / 60

    lines = [
        "# LaneOS agent evaluation (live, with Gemini)",
        "",
        f"Produced by `python -m evals.run_agent_evals` in `ai-agents/` with `{settings.gemini_model}`. It runs the real",
        "LangGraph intake and Supervisor graphs, the document checker and the knowledge search. Scenarios are hand-written",
        "and the workshop is a sample lane, so this shows how the pipeline behaves on sample cases, not",
        "results from a real dealership. A language model can answer differently on each run.",
        "",
        "| Check | Passed |",
        "|---|---|",
        f"| 1. Routing: first message read as the right kind, valid next step, warnings ({routing.total} cases) | {pct(routing)} |",
        f"| 2. End to end: chat to the right fault, paper read correctly, valid booking ({e2e.total} chats) | {pct(e2e)} |",
        f"| 3. Groundedness: knowledge answers supported by their passages ({grounding.total} answers graded) | {pct(grounding)} |",
        f"| 4. Multi-turn: follow-ups stay on subject, no other system's sources or suggestions ({multi.total} turns) | {pct(multi)} |",
        "",
        f"Knowledge questions with no written answer (sent to an advisor, not graded): {unanswered} of {len(GROUNDING_QUESTIONS)}.",
        f"Gemini calls: {calls.count}, failed or unusable: {calls.failed} (the app falls back to its rules for those), "
        f"average {calls.seconds / max(1, calls.count):.1f} s each; whole run {minutes:.1f} minutes, with calls spaced "
        f"{MIN_GAP_SECONDS} s apart for the free tier's limit.",
        "The sample workshop is the one from `evals/workshop.py` plus one AC technician (it has none), added here.",
        "",
        "## End-to-end chats",
        "",
        "| Chat | Turns | Fault found | Paper read as | Booking |",
        "|---|---|---|---|---|",
        *rows,
        "",
        *multi_turn_lines(multi, multi_rows),
        "## Failures (kept visible so they can be fixed)",
        "",
        *[f"- Routing. {n}" for n in routing.notes],
        *[f"- End to end. {n}" for n in e2e.notes],
        *[f"- Groundedness. {n}" for n in grounding.notes],
        *[f"- Multi-turn. {n}" for n in multi.notes],
        *([] if routing.notes or e2e.notes or grounding.notes or multi.notes else ["None in this run."]),
        "",
    ]
    report = "\n".join(lines)
    print(report)
    print(json.dumps({"routing": pct(routing), "e2e": pct(e2e), "grounding": pct(grounding), "multiTurn": pct(multi)}))


if __name__ == "__main__":
    main_multi_turn() if "--multi-turn" in sys.argv else main()
