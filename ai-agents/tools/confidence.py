"""Confidence scoring: a calibrated blend of several signals.

    raw = 0.40 * class probability   (text + vision evidence)
        + 0.35 * retrieval agreement (similar past repairs)
        + 0.25 * part fit            (a compatible part exists)
    confidence = calibrate(raw)      (isotonic map fitted on labelled synthetic repairs)

Calibration is loaded from models/calibration.json (see models/train_calibration.py). If the file is
missing the raw blend is used, and the API says so.
"""
import json
from bisect import bisect_right
from functools import lru_cache
from pathlib import Path

from models.diagnosis import ConfidenceBreakdown

WEIGHTS = (0.40, 0.35, 0.25)
CALIBRATION_FILE = Path(__file__).resolve().parent.parent / "models" / "calibration.json"


# The third signal was "a matching part exists". Parts are no longer guessed, so it is held at its usual value,
# which keeps the calibrated scale the same.
NO_PART_SIGNAL = 1.0


@lru_cache
def load_calibration() -> dict | None:
    """The calibration curve from models/calibration.json, or None when the file is missing."""
    if not CALIBRATION_FILE.exists():
        return None
    return json.loads(CALIBRATION_FILE.read_text(encoding="utf-8"))


def apply_calibration(raw: float, curve: dict | None) -> float:
    """Piecewise-linear interpolation over the isotonic curve (monotonic by construction)."""
    if not curve:
        return raw
    xs, ys = curve["x"], curve["y"]
    if raw <= xs[0]:
        return ys[0]
    if raw >= xs[-1]:
        return ys[-1]
    i = bisect_right(xs, raw)
    span = xs[i] - xs[i - 1]
    weight = (raw - xs[i - 1]) / span if span else 0.0
    return ys[i - 1] + weight * (ys[i] - ys[i - 1])


def blend(class_probability: float, retrieval: float, part_fit: float) -> float:
    w_class, w_retrieval, w_fit = WEIGHTS
    return w_class * class_probability + w_retrieval * retrieval + w_fit * part_fit


def score(class_probability: float, retrieval: float, part_fit: float) -> ConfidenceBreakdown:
    """Blend the three signals and calibrate the result into a confidence breakdown."""
    raw = blend(class_probability, retrieval, part_fit)
    calibrated = apply_calibration(raw, load_calibration())
    return ConfidenceBreakdown(
        classProbability=round(class_probability, 3), retrievalAgreement=round(retrieval, 3),
        partFit=round(part_fit, 3), raw=round(raw, 3), calibrated=round(min(max(calibrated, 0.0), 0.99), 3),
    )
