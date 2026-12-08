"""Step 5 - Retriever: hybrid search, rerank, compress, cite.

Pipeline for one question
  1. Embed the question and ask the store for the nearest chunks        (semantic)
  2. Ask the store for chunks containing the question's words           (keyword)
  3. Merge both lists with Reciprocal Rank Fusion (RRF): a chunk that ranks well in either list rises
  4. Rerank the merged top candidates: reward chunks that cover more of the question's words
  5. Compress each chunk to the lines that matter, so the LLM prompt stays short
  6. Return hits with numbered citations; remember the result in the cache

Input   question text, k (how many results), optional metadata filters
Output  `SearchResult` dict: {"query", "hits": [{n, title, heading, source, score, snippet, meta}], "cached"}
Failure If the embedder or semantic search fails, keyword results alone are returned (degraded but working).
"""
import hashlib
import json
import logging
import re

from rag.cache import Cache
from rag.embeddings import Embedder
from rag.store import VectorStore
from rag.text import tokens
from rag.types import Hit

log = logging.getLogger(__name__)
RRF_K = 60  # standard RRF constant: larger = flatter blending of the two rankings
CANDIDATES = 20  # how many results each search contributes before merging
SNIPPET_CHARS = 420
# Workshop records about particular cars. They are loaded (for staff tools) but never used to answer a
# question: "when is wheel alignment due?" was answered from another car's repair history, and in a real workshop
# these hold other customers' registration numbers and bills.
RECORD_TYPES = {"invoice", "inspection-report", "repair-history"}
# Keep only passages scoring at least 80% of the best one. Measured on evals/retrieval_cases.py; a fixed similarity
# cutoff (such as cosine 0.50) does not work with the offline embedder: correct answers scored 0.11-0.52 and
# questions with no answer 0.05-0.18, so any fixed line either drops real answers or lets noise through.
RELATIVE_FLOOR = 0.8
# A lift for passages whose `system:` tag matches the question's topic was tried and left out: it ranked one more
# answer first on the evaluation questions, but put the brake manual above the FAQ's direct "About 95 minutes" answer, and when
# the FAQ was lifted too, the FAQ (one passage covering every topic) pushed the oil-light guide out of first place.


class Retriever:
    """Hybrid search: vector and keyword hits fused, reranked and cached."""

    def __init__(self, embedder: Embedder, store: VectorStore, cache: Cache, ttl: int):
        self.embedder, self.store, self.cache, self.ttl = embedder, store, cache, ttl
        self.version = 0  # bumped after ingest so old cached answers are not reused

    def search(self, query: str, k: int = 5, filters: dict | None = None) -> dict:
        """Return the top `k` passages for `query` with their scores, from cache when possible."""
        key = self._cache_key(query, k, filters)
        cached = self.cache.get(key)
        if cached:
            return {**cached, "cached": True}

        vector_hits = self._semantic(query, filters)
        keyword_hits = self.store.search_keyword(query, CANDIDATES, filters)
        hits = [h for h in self._fuse(vector_hits, keyword_hits) if h.chunk.meta.get("type") not in RECORD_TYPES]
        hits = self._rerank(query, hits)
        # Drop passages far weaker than the best one: they are what mixed other systems' causes into an answer.
        floor = RELATIVE_FLOOR * hits[0].score if hits else 0.0
        hits = [h for h in hits if h.score >= floor][:k]
        for hit in hits:
            hit.snippet = compress(hit.chunk.text, query)

        result = {"query": query, "hits": [self._as_dict(i + 1, h) for i, h in enumerate(hits)]}
        self.cache.set(key, result, self.ttl)
        return {**result, "cached": False}

    # ---- steps ---------------------------------------------------------------------------------
    def _semantic(self, query, filters):
        try:
            vector = self.embedder.embed_query(query)
            return self.store.search_vector(vector, CANDIDATES, filters, self.embedder.name)
        except Exception as exc:  # network error, missing model ... fall back to keywords only
            log.warning("Semantic search failed (%s); using keyword results only", type(exc).__name__)
            return []

    @staticmethod
    def _fuse(vector_hits, keyword_hits) -> list[Hit]:
        merged: dict[str, Hit] = {}
        for rank, (chunk, _score) in enumerate(vector_hits, 1):
            hit = merged.setdefault(chunk.id, Hit(chunk=chunk))
            hit.vector_rank = rank
            hit.score += 1 / (RRF_K + rank)
        for rank, (chunk, _score) in enumerate(keyword_hits, 1):
            hit = merged.setdefault(chunk.id, Hit(chunk=chunk))
            hit.keyword_rank = rank
            hit.score += 1 / (RRF_K + rank)
        return sorted(merged.values(), key=lambda h: -h.score)

    @staticmethod
    def _rerank(query: str, hits: list[Hit]) -> list[Hit]:
        """Cheap reranker: 70% fused score (scaled to 0-1) + 30% share of query words found in the chunk.

        A cross-encoder model would be more accurate; this keeps the service light and fast. Swap it here.
        """
        wanted = set(tokens(query))
        if not hits:
            return hits
        top = max(h.score for h in hits) or 1.0
        for hit in hits:
            coverage = len(wanted & set(tokens(hit.chunk.text))) / len(wanted) if wanted else 0.0
            hit.score = 0.7 * (hit.score / top) + 0.3 * coverage
        return sorted(hits, key=lambda h: -h.score)

    def _cache_key(self, query, k, filters) -> str:
        raw = json.dumps([query.strip().lower(), k, filters or {}, self.embedder.name, self.version], sort_keys=True)
        return hashlib.sha256(raw.encode()).hexdigest()

    @staticmethod
    def _as_dict(n: int, hit: Hit) -> dict:
        c = hit.chunk
        return {"n": n, "title": c.title, "heading": c.heading, "source": c.source, "score": round(hit.score, 4),
                "snippet": hit.snippet, "text": c.text, "meta": c.meta,
                "viaVector": hit.vector_rank is not None, "viaKeyword": hit.keyword_rank is not None}


def compress(text: str, query: str, limit: int = SNIPPET_CHARS) -> str:
    """Keep the first line (title > heading) and the lines that share words with the question."""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return ""
    head, body = lines[0], lines[1:]
    wanted = set(tokens(query))
    scored = [(len(wanted & set(tokens(ln))), i, ln) for i, ln in enumerate(body)]
    chosen = sorted([s for s in scored if s[0] > 0], key=lambda s: (-s[0], s[1]))
    picked = [s[2] for s in sorted(chosen[:4], key=lambda s: s[1])] or body[:2]
    out = head + "\n" + "\n".join(picked)
    out = re.sub(r"\n{2,}", "\n", out)
    return out if len(out) <= limit else out[: limit - 1].rstrip() + "…"
