"""RAG service: the one object the API and agents talk to.

What it does  `ingest()` loads, chunks, embeds and stores the knowledge base.
              `search()` returns cited passages. `ask()` writes a short answer from those passages.
Who calls it  api/routes.py (/v1/rag/*), scripts/ingest_knowledge.py, and later the Diagnosis and Customer agents.
Model         The LLM from AI_PROVIDER (Gemini). Without a key, `ask()` still works: it returns the best
              passages as an "extractive" answer, flagged mode="extractive".
Safety        Retrieved text is treated as data (the prompt says so), the answer must cite real passage numbers,
              and an answer with no valid citation is replaced by the extractive answer. Full guardrails
              (prompt injection, PII, toxicity) arrive in the Guardrails module.
"""
import logging
import re
from pathlib import Path

from providers.ai_provider import AIProvider
from rag.cache import make_cache
from rag.chunker import chunk_document
from rag.embeddings import Embedder, get_embedder
from rag.loader import load_documents
from rag.retriever import Retriever
from rag.store import MemoryStore, PgVectorStore, VectorStore
from utils.config import Settings

log = logging.getLogger(__name__)
PROMPT_FILE = Path(__file__).resolve().parent.parent / "prompts" / "rag_answer.txt"
REPO_RAG_DIR = Path(__file__).resolve().parents[2] / "rag"


def make_store(settings: Settings) -> VectorStore:
    """MemoryStore by default, PgVectorStore when RAG_STORE=pgvector."""
    if settings.rag_store == "pgvector":
        if not settings.rag_database_url:
            raise ValueError("RAG_STORE=pgvector needs RAG_DATABASE_URL")
        return PgVectorStore(settings.rag_database_url, settings.rag_table, settings.embedding_dim)
    return MemoryStore()


# The model read the passages and found no answer in them.
_NOT_IN_PASSAGES = object()
_DOES_NOT_KNOW = re.compile(r"\b(?:do not|don't|does not|doesn't) (?:know|say|mention|cover)|could not find|cannot find|can't find|"
                            r"no information|not (?:in|mentioned in|covered (?:by|in)) the (?:passages|context)", re.I)

# Follow-up questions written by the model are shown to customers as buttons, so they are checked first.
MAX_FOLLOW_UPS = 3
_TECH_WORDS = re.compile(r"\b(?:passages?|context|ai|llm|rag|model|prompt|agents?|embeddings?|chunks?|workflow)\b", re.I)


def follow_ups(raw, question: str) -> list[str]:
    """Up to 3 short, distinct questions in plain words; anything else from the model is dropped."""
    if not isinstance(raw, list):
        return []
    seen, out = {question.strip().lower().rstrip("?")}, []
    for item in raw:
        text = " ".join(str(item).split()) if isinstance(item, str) else ""
        key = text.lower().rstrip("?")
        if (not text.endswith("?") or not 3 <= len(text.split()) <= 14 or len(text) > 100
                or _TECH_WORDS.search(text) or key in seen):
            continue
        seen.add(key)
        out.append(text)
    return out[:MAX_FOLLOW_UPS]


class RagService:
    """Knowledge base: ingests the guides, searches them and writes cited answers."""

    def __init__(self, settings: Settings, provider: AIProvider, embedder: Embedder | None = None,
                 store: VectorStore | None = None):
        self.settings, self.provider = settings, provider
        self.embedder = embedder or get_embedder()
        self.store = store or make_store(settings)
        self.retriever = Retriever(self.embedder, self.store, make_cache(settings.redis_url), settings.rag_cache_ttl_seconds)
        self.knowledge_dir = Path(settings.rag_knowledge_dir) if settings.rag_knowledge_dir else REPO_RAG_DIR

    # ---- ingestion -------------------------------------------------------------------------------
    def ingest(self, folder: Path | None = None) -> dict:
        """Load -> chunk -> embed -> store. Safe to run again: chunk ids are stable, so rows are updated."""
        folder = folder or self.knowledge_dir
        documents = load_documents(folder)
        chunks = [c for d in documents for c in chunk_document(d)]
        if chunks:
            vectors = self.embedder.embed_documents([c.text for c in chunks])
            self.store.upsert(chunks, vectors, self.embedder.name)
        self.retriever.version += 1  # invalidate cached searches
        log.info("RAG ingest: %d documents, %d chunks, embedder %s", len(documents), len(chunks), self.embedder.name)
        return {"documents": len(documents), "chunks": len(chunks), "embedder": self.embedder.name}

    def ensure_ready(self) -> None:
        """The memory store starts empty on every restart, so load the knowledge base the first time it is used."""
        if isinstance(self.store, MemoryStore) and self.store.count() == 0:
            self.ingest()

    # ---- search and answer -----------------------------------------------------------------------
    def search(self, query: str, k: int | None = None, filters: dict | None = None) -> dict:
        self.ensure_ready()
        return self.retriever.search(query, k or self.settings.rag_top_k, filters)

    def ask(self, question: str, k: int | None = None, filters: dict | None = None) -> dict:
        """Search, then answer from the passages found (model answer with citations, or an extract)."""
        result = self.search(question, k, filters)
        hits = result["hits"]
        citations = [{"n": h["n"], "title": h["title"], "heading": h["heading"], "source": h["source"],
                      "system": h["meta"].get("system", "")} for h in hits]
        if not hits:
            return {"answer": "I could not find this in the knowledge base.", "mode": "none", "confident": False,
                    "citations": [], "cached": result["cached"]}

        answer = self._generate(question, hits)
        if answer is _NOT_IN_PASSAGES:  # an honest "I do not know" beats copying the nearest, possibly unrelated, passage
            return {"answer": "I could not find this in the knowledge base.", "mode": "none", "confident": False,
                    "citations": [], "cached": result["cached"]}
        if answer is None:
            return self._extractive(hits, citations, result["cached"])
        # Sources are only the passages the answer cites: a retrieved but unused suspension passage once showed up
        # next to an answer about the oil light.
        used = answer.pop("used")
        return {**answer, "mode": "llm", "citations": [c for c in citations if c["n"] in used], "cached": result["cached"]}

    def _generate(self, question: str, hits: list[dict]) -> dict | object | None:
        if not self.provider.available:
            return None
        context = "\n\n".join(f"[{h['n']}] {h['snippet']}" for h in hits)
        reply = self.provider.generate_json(PROMPT_FILE.read_text(encoding="utf-8"),
                                            f"Context passages:\n{context}\n\nQuestion: {question}")
        if not reply or not isinstance(reply.get("answer"), str):
            return None
        used = {int(n) for n in re.findall(r"\[(\d+)\]", reply["answer"])}
        if not used and _DOES_NOT_KNOW.search(reply["answer"]):
            return _NOT_IN_PASSAGES
        if not used or not used <= {h["n"] for h in hits}:  # no citation, or a citation to a passage that does not exist
            log.warning("RAG answer rejected: missing or invalid citations %s", sorted(used))
            return None
        check = reply.get("suggest_service_check")
        return {"answer": reply["answer"], "confident": bool(reply.get("confident", True)), "used": used,
                "followUps": follow_ups(reply.get("follow_up_questions"), question),
                "serviceCheck": check if isinstance(check, bool) else None}

    @staticmethod
    def _extractive(hits: list[dict], citations: list[dict], cached: bool) -> dict:
        best = hits[0]
        return {"answer": f"{best['snippet']} [1]", "mode": "extractive", "confident": best["score"] >= 0.6,
                "citations": citations[:1], "cached": cached}

    def status(self) -> dict:
        return {"embedder": self.embedder.name, "store": type(self.store).__name__, "chunks": self.store.count(),
                "llmAnswers": self.provider.available, "knowledgeDir": str(self.knowledge_dir)}
