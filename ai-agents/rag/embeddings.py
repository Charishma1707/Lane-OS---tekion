"""Step 3 - Embeddings: turn text into a list of numbers so "similar meaning" becomes "nearby".

Three interchangeable embedders, chosen by EMBEDDING_PROVIDER in .env (no code change):
  local   BAAI/bge-small-en-v1.5 through sentence-transformers. Free, runs on CPU, ~130 MB download.
  gemini  Google's embedding API (uses GEMINI_API_KEY). No download, so it suits small free servers.
  hash    Feature hashing of words. Offline and instant, but only matches shared words. Used for the live demo
          and as a safe fallback; it is NOT a real semantic model.

All of them return unit-length vectors with EMBEDDING_DIM (384) numbers, so they plug into the same store.
Failure cases: a missing package or key raises `EmbeddingUnavailable`; `get_embedder()` then falls back to `hash`
and logs a warning, so the service keeps running.
"""
import hashlib
import logging
from abc import ABC, abstractmethod
from functools import lru_cache

import httpx
import numpy as np

from rag.text import tokens
from utils.config import get_settings

log = logging.getLogger(__name__)
BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "  # BGE works better with this on questions


class EmbeddingUnavailable(RuntimeError):
    """Raised when the configured embedding model cannot be used."""
    pass


def _normalise(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return matrix / norms


class Embedder(ABC):
    """Interface for turning passages and questions into normalised vectors."""
    name = "base"
    dim = 384

    @abstractmethod
    def embed_documents(self, texts: list[str]) -> np.ndarray:
        """Embed passages. Returns array shape (len(texts), dim)."""

    def embed_query(self, text: str) -> np.ndarray:
        """Embed one search question. Returns shape (dim,)."""
        return self.embed_documents([text])[0]


class HashEmbedder(Embedder):
    name = "hash"

    def __init__(self, dim: int = 384):
        self.dim = dim

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        out = np.zeros((len(texts), self.dim), dtype=np.float32)
        for row, text in enumerate(texts):
            words = tokens(text)
            # unigrams and bigrams; the hash decides which slot a word adds to (stable across runs)
            for gram in words + [f"{a}_{b}" for a, b in zip(words, words[1:])]:
                digest = hashlib.md5(gram.encode()).digest()
                slot = int.from_bytes(digest[:4], "little") % self.dim
                out[row, slot] += 1.0 if digest[4] % 2 == 0 else -1.0  # random sign keeps unrelated words from piling up
        return _normalise(out)


class LocalEmbedder(Embedder):
    """sentence-transformers model run on this machine."""

    def __init__(self, model_name: str, dim: int = 384):
        try:
            from sentence_transformers import SentenceTransformer  # heavy import, so only when needed
        except ImportError as exc:
            raise EmbeddingUnavailable("Install requirements-rag.txt to use EMBEDDING_PROVIDER=local") from exc
        self.name = f"local:{model_name}"
        self.dim = dim
        self._model = SentenceTransformer(model_name)  # downloads on first use, then cached on disk

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        return np.asarray(self._model.encode(texts, normalize_embeddings=True, batch_size=32), dtype=np.float32)

    def embed_query(self, text: str) -> np.ndarray:
        return self.embed_documents([BGE_QUERY_PREFIX + text])[0]


class GeminiEmbedder(Embedder):
    """Gemini embeddings over REST."""
    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:batchEmbedContents"

    def __init__(self, api_key: str, model: str, dim: int = 384, client: httpx.Client | None = None):
        if not api_key:
            raise EmbeddingUnavailable("GEMINI_API_KEY is empty")
        self.name = f"gemini:{model}"
        self.dim, self._key, self._model = dim, api_key, model
        self._client = client or httpx.Client(timeout=30)

    def _batch(self, texts: list[str], task: str) -> np.ndarray:
        body = {"requests": [{"model": f"models/{self._model}", "content": {"parts": [{"text": t}]},
                              "taskType": task, "outputDimensionality": self.dim} for t in texts]}
        response = self._client.post(self.URL.format(model=self._model), json=body,
                                     headers={"x-goog-api-key": self._key})  # key in a header, never the URL
        response.raise_for_status()
        vectors = [item["values"] for item in response.json()["embeddings"]]
        return _normalise(np.asarray(vectors, dtype=np.float32))  # shortened vectors must be re-normalised

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        parts = [self._batch(texts[i:i + 100], "RETRIEVAL_DOCUMENT") for i in range(0, len(texts), 100)]
        return np.vstack(parts) if parts else np.zeros((0, self.dim), dtype=np.float32)

    def embed_query(self, text: str) -> np.ndarray:
        return self._batch([text], "RETRIEVAL_QUERY")[0]


@lru_cache
def get_embedder() -> Embedder:
    """The embedder named by EMBEDDING_PROVIDER (local, gemini or hash); the offline hash embedder if it cannot load."""
    settings = get_settings()
    choice = settings.embedding_provider.lower()
    try:
        if choice == "local":
            return LocalEmbedder(settings.embedding_model, settings.embedding_dim)
        if choice == "gemini":
            return GeminiEmbedder(settings.gemini_api_key, settings.gemini_embedding_model, settings.embedding_dim)
        if choice != "hash":
            raise ValueError(f"Unknown EMBEDDING_PROVIDER '{choice}' (use local, gemini or hash)")
    except EmbeddingUnavailable as exc:
        log.warning("Embedder '%s' unavailable (%s); using the offline hash embedder", choice, exc)
    return HashEmbedder(settings.embedding_dim)
