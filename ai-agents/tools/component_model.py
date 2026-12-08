"""Which part a complaint talks about, from the team's own TF-IDF model (trained on US owner complaints).

It only names a likely part. It never says whether something is wrong, and when the file or its packages
are missing it answers "not available" so a person looks instead.
"""
import json
import logging
from pathlib import Path

DEFAULT_GATE = 0.7
UNAVAILABLE = {"available": False, "component": None, "score": None, "sure": False}
log = logging.getLogger(__name__)


class ComponentModel:
    """Names the car part a complaint is about, using the team's trained TF-IDF model."""

    def __init__(self, pipeline=None, gate: float = DEFAULT_GATE):
        self.pipeline = pipeline
        self.gate = gate

    @classmethod
    def load(cls, path: str) -> "ComponentModel":
        """The file is a pickle, so only point this at a model your own team trained."""
        model_file = Path(path)
        if not model_file.is_file():
            return cls()
        try:
            import joblib

            pipeline = joblib.load(model_file)
            meta = model_file.with_name(f"{model_file.stem}_meta.json")
            gate = json.loads(meta.read_text(encoding="utf-8"))["gate"] if meta.is_file() else DEFAULT_GATE
        except Exception as error:  # a missing package or an unreadable file must not stop the service
            log.warning("Complaint model not loaded: %s", error)
            return cls()
        return cls(pipeline, float(gate))

    def classify(self, text: str) -> dict:
        """Most likely component and its score; `sure` is True only above the gate."""
        if self.pipeline is None:
            return dict(UNAVAILABLE)
        # The same cleaning the training notebook used.
        cleaned = " ".join(text.replace("�", "'").split())
        vectorizer = self.pipeline.named_steps["tfidfvectorizer"]
        words = [w for w in vectorizer.build_analyzer()(cleaned) if " " not in w]
        scores = list(self.pipeline.predict_proba([cleaned])[0])
        best = max(range(len(scores)), key=scores.__getitem__)
        score = round(float(scores[best]), 3)
        known = any(w in vectorizer.vocabulary_ for w in words)
        return {"available": True, "component": str(self.pipeline.classes_[best]), "score": score, "sure": known and score >= self.gate}
