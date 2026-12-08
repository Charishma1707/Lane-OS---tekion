"""Fits the confidence calibration curve and writes models/calibration.json.

Run from ai-agents/:   python -m models.train_calibration

Method: blend class probability + retrieval agreement + part fit into a raw score,
then fit an isotonic (monotone) map from raw score to the observed probability of being correct, using
labelled repairs. Here the labelled set is SYNTHETIC (noisy paraphrases of known faults), so the result is
a working placeholder; replace the dataset with real held-out repairs for production.
"""
import json
import random
from pathlib import Path

from agents.diagnosis_agent import VISION_AGREEMENT_BONUS
from models.diagnosis import HistoricalRepair
from models.service_catalog import FAULT_CATALOG
from models.training_complaints import COMPLAINTS
from tools import confidence, retrieval, text_rules

OUTPUT = Path(__file__).with_name("calibration.json")
SEED = 7
SAMPLES_PER_FAULT = 400
HISTORY_SIZE = 300
TARGET_PRECISION = 0.95

# MODELLING ASSUMPTIONS (synthetic stand-in for real labelled repairs):
#  * A text-only complaint rarely pins down the root cause, so 15% of repairs end up with a different fault.
#  * A photo that visibly confirms the fault removes most of that doubt (3% residual).
LABEL_NOISE_TEXT_ONLY = 0.15
LABEL_NOISE_WITH_PHOTO = 0.03
PHOTO_SHARE = 0.4
VISION_MATCH_RATE = 0.85  # how often the vision description actually shows the true fault


def _noisy(text: str, rng: random.Random) -> str:
    """Drop words and sprinkle distractor keywords, mimicking vague or mixed-up customer descriptions."""
    words = [w for w in text.split() if rng.random() > 0.25] or text.split()[:2]
    if rng.random() < 0.30:
        words.append(rng.choice(rng.choice(FAULT_CATALOG).keywords))
    return " ".join(words)


def _history(rng: random.Random) -> list[HistoricalRepair]:
    faults = list(COMPLAINTS)
    return [HistoricalRepair(fault=(f := rng.choice(faults)), summary=rng.choice(COMPLAINTS[f])) for _ in range(HISTORY_SIZE)]


def _vision_text(truth: str, rng: random.Random) -> str:
    """Pretend vision description: usually mentions the true fault's parts, sometimes a distractor."""
    profile = next(f for f in FAULT_CATALOG if f.fault == truth)
    source = profile.keywords if rng.random() < VISION_MATCH_RATE else rng.choice(FAULT_CATALOG).keywords
    return " ".join(rng.sample(list(source), k=min(2, len(source))))


def _samples(rng: random.Random, history: list[HistoricalRepair]) -> list[tuple[float, int]]:
    rows = []
    faults = list(COMPLAINTS)
    for truth, phrases in COMPLAINTS.items():
        for _ in range(SAMPLES_PER_FAULT):
            text = _noisy(rng.choice(phrases), rng)
            with_photo = rng.random() < PHOTO_SHARE
            vision = _vision_text(truth, rng) if with_photo else ""
            predicted, class_probability = text_rules.classify(f"{text} {vision}")[0]
            if vision and text_rules.keyword_matches(vision).get(predicted, 0) > 0:
                class_probability = min(0.99, class_probability + VISION_AGREEMENT_BONUS)
            agreement = retrieval.retrieval_agreement(f"{text} {vision}", predicted, history)
            raw = confidence.blend(class_probability, agreement, 1.0)
            noise = LABEL_NOISE_WITH_PHOTO if with_photo else LABEL_NOISE_TEXT_ONLY
            label = rng.choice([f for f in faults if f != truth]) if rng.random() < noise else truth
            rows.append((raw, int(predicted == label)))
    return rows


def isotonic_fit(rows: list[tuple[float, int]]) -> dict:
    """Pool-adjacent-violators: the monotone non-decreasing curve closest to the data."""
    blocks = [[x, y, 1.0] for x, y in sorted(rows)]  # [mean x, mean y, weight]
    merged: list[list[float]] = []
    for block in blocks:
        merged.append(block)
        while len(merged) > 1 and merged[-2][1] > merged[-1][1]:
            b, a = merged.pop(), merged.pop()
            weight = a[2] + b[2]
            merged.append([(a[0] * a[2] + b[0] * b[2]) / weight, (a[1] * a[2] + b[1] * b[2]) / weight, weight])
    xs, ys = [], []
    for x, y, _ in merged:
        if xs and x <= xs[-1]:
            continue  # keep x strictly increasing for interpolation
        xs.append(round(x, 4))
        ys.append(round(y, 4))
    return {"x": xs, "y": ys}


def expected_calibration_error(pairs: list[tuple[float, int]], bins: int = 10) -> float:
    """Average gap between predicted confidence and observed accuracy over equal-width bins."""
    total, error = len(pairs), 0.0
    for i in range(bins):
        bucket = [(p, o) for p, o in pairs if i / bins <= p < (i + 1) / bins or (i == bins - 1 and p == 1.0)]
        if bucket:
            error += len(bucket) / total * abs(sum(p for p, _ in bucket) / len(bucket) - sum(o for _, o in bucket) / len(bucket))
    return round(error, 4)


def main() -> None:
    """Fit the calibration curve on synthetic history, report it on held-out data and write calibration.json."""
    rng = random.Random(SEED)
    history = _history(rng)
    data = _samples(rng, history)
    rng.shuffle(data)
    split = int(len(data) * 0.7)
    train, held_out = data[:split], data[split:]

    curve = isotonic_fit(train)
    calibrated = [(confidence.apply_calibration(raw, curve), ok) for raw, ok in held_out]
    raw_pairs = [(min(raw, 1.0), ok) for raw, ok in held_out]

    # Smallest calibrated score at which held-out precision reaches the 95% target.
    threshold = next((t / 100 for t in range(50, 100)
                      if (sel := [ok for p, ok in calibrated if p >= t / 100]) and len(sel) >= 10 and sum(sel) / len(sel) >= TARGET_PRECISION), None)
    metrics = {
        "dataset": "synthetic", "trainSamples": len(train), "heldOutSamples": len(held_out),
        "heldOutAccuracy": round(sum(ok for _, ok in held_out) / len(held_out), 4),
        "eceBeforeCalibration": expected_calibration_error(raw_pairs),
        "eceAfterCalibration": expected_calibration_error(calibrated),
        "scoreForTargetPrecision": threshold, "targetPrecision": TARGET_PRECISION,
        "assumptions": {"labelNoiseTextOnly": LABEL_NOISE_TEXT_ONLY, "labelNoiseWithPhoto": LABEL_NOISE_WITH_PHOTO},
        "note": "Calibrated on synthetic labelled complaints; re-run with real held-out repairs for production.",
    }
    OUTPUT.write_text(json.dumps({"x": curve["x"], "y": curve["y"], "metrics": metrics}, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
