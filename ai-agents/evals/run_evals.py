"""Offline evaluation of LaneOS's decision components. Needs no API keys and gives the same numbers on every run.

    cd ai-agents
    .venv\\Scripts\\python -m evals.run_evals            offline only
    .venv\\Scripts\\python -m evals.run_evals --gemini   also scores Gemini (needs GEMINI_API_KEY in .env; about 60 calls)

What it measures
  1. Diagnosis: top-1 accuracy of the offline fault classifier (tools/text_rules.py) on hand-written complaints.
     With --gemini, also Gemini on its own and the blend the app uses (agents/diagnosis_agent.py LLM_WEIGHT).
  2. Routing: accuracy of the offline intent rules (agents/router_agent.py by_rules) on hand-written messages.
     With --gemini, also Gemini with the app's router prompt.
  3. Scheduling: the OR-Tools CP-SAT scheduler (tools/scheduler/solver.py) against first-come-first-served
     assignment on seeded synthetic service days, using the same technicians, bays, skills and shifts.
  4. Knowledge search: whether the right guide comes back for hand-written customer questions
     (evals/retrieval_cases.py), and how many passages from unrelated guides come with it.

The report is printed to the screen.
"""
import os
import random
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)  # settings read ai-agents/.env

from agents.diagnosis_agent import LLM_WEIGHT, DiagnosisAgent  # noqa: E402
from agents.router_agent import INTENTS, by_rules  # noqa: E402
from evals.retrieval_cases import RETRIEVAL_CASES  # noqa: E402
from evals.scenarios import DIAGNOSIS_CASES, ROUTING_CASES  # noqa: E402
from models.diagnosis import DiagnoseRequest, VehicleInfo  # noqa: E402
from models.service_catalog import FAULT_CATALOG  # noqa: E402
from prompts import load_prompt  # noqa: E402
from tools.scheduler.model import BaySpec, JobSpec, TechSpec  # noqa: E402
from tools.scheduler.solver import bay_fits, solve  # noqa: E402
from tools.text_rules import classify  # noqa: E402

SEED = 42
DAYS = 20
JOBS_PER_DAY = (12, 18)
STEP_MIN = 5


# ---------- 1 and 2: classification ----------

def score_labels(cases, predict):
    correct, misses, per_label = 0, [], defaultdict(lambda: [0, 0])
    for text, expected in cases:
        got = predict(text)
        per_label[expected][1] += 1
        if got == expected:
            correct += 1
            per_label[expected][0] += 1
        else:
            misses.append((text, expected, got))
    return correct, len(cases), dict(per_label), misses


# ---------- 1 and 2 with Gemini ----------

FAILED = "(no answer)"


class GeminiScorer:
    """Calls Gemini the way the app does and keeps each answer, so one call serves both Gemini-only and the blend."""

    def __init__(self):
        from providers.gemini_provider import GeminiProvider
        from utils.config import get_settings

        settings = get_settings()
        if not settings.gemini_api_key:
            raise SystemExit("GEMINI_API_KEY is not set in ai-agents/.env")
        self.model = settings.gemini_model
        self.provider = GeminiProvider(settings.gemini_api_key, settings.gemini_model, settings.ai_timeout_seconds)
        self.agent = DiagnosisAgent(self.provider, threshold=0.95)
        self.failures = 0
        self.seconds: list[float] = []
        self._diagnosis: dict[str, dict[str, float] | None] = {}

    def _timed(self, fn):
        started = time.perf_counter()
        result = fn()
        self.seconds.append(time.perf_counter() - started)
        if result is None:
            self.failures += 1
        return result

    def llm_probabilities(self, text: str):
        if text not in self._diagnosis:
            request = DiagnoseRequest(complaintText=text, vehicle=VehicleInfo(make="Toyota", model="Innova Crysta", year=2021))
            self._diagnosis[text] = self._timed(lambda: self.agent._llm_probabilities(text, request))
        return self._diagnosis[text]

    def gemini_fault(self, text: str) -> str:
        probs = self.llm_probabilities(text)
        return max(probs, key=probs.get) if probs else FAILED

    def blended_fault(self, text: str) -> str:
        """Same formula as DiagnosisAgent._classify; falls back to the rules when Gemini gives no answer, as the app does."""
        rules = dict(classify(text))
        probs = self.llm_probabilities(text)
        if not probs:
            return max(rules, key=rules.get)
        combined = {f.fault: LLM_WEIGHT * probs.get(f.fault, 0.0) + (1 - LLM_WEIGHT) * rules.get(f.fault, 0.0)
                    for f in FAULT_CATALOG}
        return max(combined, key=combined.get)

    def intent(self, message: str) -> str:
        reply = self._timed(lambda: self.provider.generate_json(load_prompt("router"), message))
        if reply is None:
            return FAILED
        intent = str(reply.get("intent", "")).upper()
        return intent if intent in INTENTS else f"invalid answer {intent or '(empty)'}"


# ---------- 3: scheduling ----------

def make_day(rng: random.Random):
    techs = [
        TechSpec("T1", {"BRAKES", "SUSPENSION", "GENERAL"}),
        TechSpec("T2", {"ELECTRICAL", "AC", "GENERAL"}),
        TechSpec("T3", {"ENGINE", "GENERAL", "TRANSMISSION"}),
        TechSpec("T4", {"ALIGNMENT", "SUSPENSION", "GENERAL"}),
        TechSpec("T5", {"BRAKES", "ENGINE", "GENERAL"}),
        TechSpec("T6", {"ELECTRICAL", "TRANSMISSION", "AC", "GENERAL"}),
    ]
    bays = [BaySpec("B1", "BRAKES"), BaySpec("B2", "ELECTRICAL"), BaySpec("B3", "ALIGNMENT"),
            BaySpec("B4", "GENERAL"), BaySpec("B5", "GENERAL")]
    jobs = []
    for i in range(rng.randint(*JOBS_PER_DAY)):
        fault = rng.choice(FAULT_CATALOG)
        ready = 9 * 60 + rng.randrange(0, 6 * 60, 15)  # customers arrive 9:00 to 15:00
        jobs.append(JobSpec(f"J{i:02d}", fault.minutes, fault.skill, fault.bay_kind, ready_min=ready,
                            promised_end_min=ready + fault.minutes + 60))
    return jobs, techs, bays


def fcfs(jobs, techs, bays):
    """Baseline: take customers in arrival order; give each the first moment any fitting technician and bay are free."""
    busy = defaultdict(list)  # resource id -> [(start, end)]

    def free(res, s, e):
        return all(e <= a or s >= b for a, b in busy[res])

    placed = {}
    for job in sorted(jobs, key=lambda j: (j.ready_min, j.job_id)):
        found = None
        for s in range(job.ready_min, 18 * 60 - job.duration + 1, STEP_MIN):
            e = s + job.duration
            tech = next((t for t in techs if job.skill in t.skills and t.shift_start <= s and e <= t.shift_end
                         and free(t.tech_id, s, e)), None)
            bay = next((b for b in bays if bay_fits(job.bay_kind, b.kind) and free(b.bay_id, s, e)), None)
            if tech and bay:
                found = (s, e)
                busy[tech.tech_id].append(found)
                busy[bay.bay_id].append(found)
                break
        placed[job.job_id] = found
    return placed


def metrics(jobs, placed):
    late = tardy = wait = done = 0
    for job in jobs:
        slot = placed.get(job.job_id)
        if not slot:
            continue
        done += 1
        s, e = slot
        wait += s - job.ready_min
        over = max(0, e - job.promised_end_min)
        tardy += over
        late += over > 0
    return {"scheduled": done, "late": late, "tardy": tardy, "wait": wait}


def run_scheduling():
    rng = random.Random(SEED)
    totals = {"ortools": Counter(), "fcfs": Counter()}
    days_compared = infeasible = 0
    for _ in range(DAYS):
        jobs, techs, bays = make_day(rng)
        result = solve(jobs, techs, bays, time_limit_sec=3.0)
        if result.status == "infeasible":
            infeasible += 1
            continue
        days_compared += 1
        opt = {a.job_id: (a.start_min, a.end_min) for a in result.assignments.values()}
        totals["ortools"].update(metrics(jobs, opt))
        totals["fcfs"].update(metrics(jobs, fcfs(jobs, techs, bays)))
        totals["ortools"]["jobs"] += len(jobs)
        totals["fcfs"]["jobs"] += len(jobs)
    return totals, days_compared, infeasible


# ---------- 4: knowledge search ----------

def run_retrieval(k: int = 3):
    """Search every test question offline (hash embedder, in-memory index) and score the top k passages."""
    from providers.rules_provider import RulesProvider
    from rag.embeddings import HashEmbedder
    from rag.service import RagService
    from rag.store import MemoryStore
    from utils.config import Settings

    rag = RagService(Settings(_env_file=None, rag_store="memory"), RulesProvider(), embedder=HashEmbedder(),
                     store=MemoryStore())
    rag.ensure_ready()
    first = anywhere = off_topic = returned = 0
    misses = []
    for question, good in RETRIEVAL_CASES:
        sources = [h["source"].replace("\\", "/").split("knowledge/")[-1] for h in rag.search(question, k=k)["hits"]]
        first += bool(sources) and sources[0] in good
        anywhere += any(s in good for s in sources)
        wrong = [s for s in sources if s not in good]
        off_topic += len(wrong)
        returned += len(sources)
        if not sources or sources[0] not in good:
            misses.append((question, sources[0] if sources else "nothing"))
    return {"n": len(RETRIEVAL_CASES), "first": first, "anywhere": anywhere, "off_topic": off_topic,
            "returned": returned, "misses": misses}


# ---------- report ----------

def pct(a, b):
    return f"{100 * a / b:.1f}%" if b else "n/a"


def change(new, old):
    return f"{100 * (old - new) / old:.0f}% lower" if old else "n/a"


def main() -> None:
    d_ok, d_n, d_per, d_miss = score_labels(DIAGNOSIS_CASES, lambda t: classify(t)[0][0])
    r_ok, r_n, r_per, r_miss = score_labels(ROUTING_CASES, by_rules)
    sched, days, infeasible = run_scheduling()
    o, f = sched["ortools"], sched["fcfs"]
    ret = run_retrieval()

    lines = [
        "# LaneOS offline evaluation results",
        "",
        "Produced by `python -m evals.run_evals` in `ai-agents/`. No API keys; the same numbers on every run.",
        "The scenarios are hand-written (`evals/scenarios.py`) and the service days are synthetic (seed 42),",
        "so these numbers show how the components behave on test data, not results from a real dealership.",
        "",
        "## 1. Diagnosis (offline fault classifier)",
        "",
        f"Top-1 accuracy: **{pct(d_ok, d_n)}** ({d_ok} of {d_n} complaints, {len(DIAGNOSIS_CASES) - 30} of them deliberately hard).",
        "This is the keyword classifier used as the fallback and as the second opinion next to Gemini; the Gemini path is not scored here.",
        "",
        "| Fault | Correct |", "|---|---|",
        *[f"| {k} | {v[0]} / {v[1]} |" for k, v in sorted(d_per.items())],
        "",
        "## 2. Message routing (offline intent rules)",
        "",
        f"Accuracy: **{pct(r_ok, r_n)}** ({r_ok} of {r_n} messages).",
        "",
        "| Intent | Correct |", "|---|---|",
        *[f"| {k} | {v[0]} / {v[1]} |" for k, v in sorted(r_per.items())],
        "",
        "## 3. Scheduling: OR-Tools CP-SAT vs first-come-first-served",
        "",
        f"{days} synthetic service days compared (6 technicians, 5 bays, 12 to 18 jobs a day; {infeasible} days had no",
        "schedule meeting every constraint and were skipped). Each job is promised for 60 minutes after its own duration.",
        "",
        "| Measure | First-come-first-served | OR-Tools | Change |", "|---|---|---|---|",
        f"| Jobs scheduled | {f['scheduled']} of {f['jobs']} | {o['scheduled']} of {o['jobs']} | |",
        f"| Jobs finishing late | {f['late']} | {o['late']} | {change(o['late'], f['late'])} |",
        f"| Total minutes late | {f['tardy']} | {o['tardy']} | {change(o['tardy'], f['tardy'])} |",
        f"| Total customer wait before start (min) | {f['wait']} | {o['wait']} | {change(o['wait'], f['wait'])} |",
        "",
        "## 4. Knowledge search (customer questions)",
        "",
        f"{ret['n']} hand-written questions (`evals/retrieval_cases.py`), each with the guides a good answer may come",
        "from. Offline embedder, top 3 passages. Workshop records about particular cars (invoices, inspection",
        "reports, repair history) are never searched for customer answers.",
        "",
        "| Measure | Result |", "|---|---|",
        f"| Right guide first | {ret['first']} of {ret['n']} ({pct(ret['first'], ret['n'])}) |",
        f"| Right guide in the top 3 | {ret['anywhere']} of {ret['n']} ({pct(ret['anywhere'], ret['n'])}) |",
        f"| Passages from unrelated guides | {ret['off_topic']} of {ret['returned']} "
        f"({pct(ret['off_topic'], ret['returned'])}) |",
        "",
        "## Misses (so they can be fixed, not hidden)",
        "",
        *[f"- Diagnosis: \"{t}\" expected {e}, got {g}" for t, e, g in d_miss],
        *[f"- Routing: \"{t}\" expected {e}, got {g}" for t, e, g in r_miss],
        *[f"- Search: \"{q}\" first result was {s}" for q, s in ret["misses"]],
        "",
    ]
    report = "\n".join(lines)
    print(report)

    if "--gemini" in sys.argv:
        run_gemini((d_ok, d_n), (r_ok, r_n))


def run_gemini(offline_diagnosis, offline_routing) -> None:
    scorer = GeminiScorer()
    g_ok, g_n, _, g_miss = score_labels(DIAGNOSIS_CASES, scorer.gemini_fault)
    b_ok, b_n, _, b_miss = score_labels(DIAGNOSIS_CASES, scorer.blended_fault)
    gr_ok, gr_n, _, gr_miss = score_labels(ROUTING_CASES, scorer.intent)
    calls = len(scorer.seconds)
    median_s = sorted(scorer.seconds)[calls // 2] if calls else 0
    lines = [
        "# LaneOS evaluation with Gemini",
        "",
        f"Produced by `python -m evals.run_evals --gemini` in `ai-agents/` with model `{scorer.model}`.",
        "Same hand-written scenarios as the offline run. A language model can answer differently from run to run,",
        "so these numbers can move by a case or two when run again.",
        "",
        "| Test | Offline rules | Gemini alone | What the app uses |",
        "|---|---|---|---|",
        f"| Diagnosis, {g_n} complaints | {pct(*offline_diagnosis)} | {pct(g_ok, g_n)} | {pct(b_ok, b_n)} "
        f"({round(LLM_WEIGHT * 100)}% Gemini + {round((1 - LLM_WEIGHT) * 100)}% rules) |",
        f"| Routing, {gr_n} messages | {pct(*offline_routing)} | {pct(gr_ok, gr_n)} | Gemini, rules if it gives no answer |",
        "",
        f"Gemini calls: {calls}, failed or unusable: {scorer.failures}, median time per call: {median_s:.1f} s.",
        "",
        "## Misses",
        "",
        *[f"- Diagnosis (Gemini alone): \"{t}\" expected {e}, got {g}" for t, e, g in g_miss],
        *[f"- Diagnosis (app blend): \"{t}\" expected {e}, got {g}" for t, e, g in b_miss],
        *[f"- Routing (Gemini): \"{t}\" expected {e}, got {g}" for t, e, g in gr_miss],
        "",
    ]
    report = "\n".join(lines)
    print(report)


if __name__ == "__main__":
    main()
