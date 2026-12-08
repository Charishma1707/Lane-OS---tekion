"""Step 4 - Vector storage and the two kinds of search.

Two stores with the same interface:
  MemoryStore    Everything in RAM. No database needed; used for a first local run and the live demo.
  PgVectorStore  Postgres + the `vector` extension (Supabase has it). This is the production store.

Each store answers two questions for the retriever:
  search_vector()   "which chunks have nearby meaning?"  (cosine similarity)
  search_keyword()  "which chunks contain these words?"  (Postgres full-text / simple word scoring)
Both accept `filters`, e.g. {"language": "hi", "type": "faq"}, to search only part of the knowledge base.

Rows remember which embedder produced them, so vectors from different models are never compared.
"""
import json
import logging
import re
from abc import ABC, abstractmethod
from collections import Counter

import numpy as np

from rag.text import tokens
from rag.types import Chunk

log = logging.getLogger(__name__)
SAFE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]*$")


class VectorStore(ABC):
    """Interface for where passages and their vectors are kept."""

    @abstractmethod
    def upsert(self, chunks: list[Chunk], vectors: np.ndarray, embedder: str) -> None: ...

    @abstractmethod
    def search_vector(self, vector: np.ndarray, k: int, filters: dict | None, embedder: str) -> list[tuple[Chunk, float]]: ...

    @abstractmethod
    def search_keyword(self, query: str, k: int, filters: dict | None) -> list[tuple[Chunk, float]]: ...

    @abstractmethod
    def count(self) -> int: ...

    @abstractmethod
    def clear(self) -> None: ...


def _matches(chunk: Chunk, filters: dict | None) -> bool:
    return all(str(chunk.meta.get(key)) == str(value) for key, value in (filters or {}).items())


class MemoryStore(VectorStore):
    """In-memory store, rebuilt from the guides at startup."""

    def __init__(self):
        self._chunks: dict[str, Chunk] = {}
        self._vectors: dict[str, np.ndarray] = {}
        self._embedder: dict[str, str] = {}

    def upsert(self, chunks, vectors, embedder):
        for chunk, vector in zip(chunks, vectors, strict=True):
            self._chunks[chunk.id], self._vectors[chunk.id], self._embedder[chunk.id] = chunk, vector, embedder

    def search_vector(self, vector, k, filters, embedder):
        ids = [i for i, c in self._chunks.items() if self._embedder[i] == embedder and _matches(c, filters)]
        if not ids:
            return []
        scores = np.vstack([self._vectors[i] for i in ids]) @ vector  # unit vectors: dot product = cosine
        order = np.argsort(-scores)[:k]
        return [(self._chunks[ids[j]], float(scores[j])) for j in order]

    def search_keyword(self, query, k, filters):
        wanted = set(tokens(query))
        if not wanted:
            return []
        n = len(self._chunks) or 1
        doc_freq = Counter(t for c in self._chunks.values() for t in set(tokens(c.text)))
        results = []
        for chunk in self._chunks.values():
            if not _matches(chunk, filters):
                continue
            counts = Counter(tokens(chunk.text))
            # rare words count more (a simple version of BM25's idea)
            score = sum((1 + np.log(counts[t])) * np.log(1 + n / doc_freq[t]) for t in wanted if counts[t])
            if score > 0:
                results.append((chunk, float(score)))
        return sorted(results, key=lambda r: -r[1])[:k]

    def count(self):
        return len(self._chunks)

    def clear(self):
        self._chunks.clear(), self._vectors.clear(), self._embedder.clear()


class PgVectorStore(VectorStore):
    """PostgreSQL with pgvector, shared by every server copy."""

    def __init__(self, url: str, table: str = "rag_chunks", dim: int = 384):
        if not SAFE_IDENTIFIER.match(table):  # the table name goes into SQL text, so it must be a plain identifier
            raise ValueError("RAG_TABLE must be lowercase letters, digits and underscores")
        import psycopg  # optional dependency (requirements-rag.txt)

        self._psycopg, self._url, self._table, self._dim = psycopg, url, table, dim
        self._ensure_schema()

    def _connect(self):
        from pgvector.psycopg import register_vector

        conn = self._psycopg.connect(self._url, autocommit=True, prepare_threshold=None)  # no prepared statements: pooler safe
        register_vector(conn)
        return conn

    def _ensure_schema(self) -> None:
        t = self._table
        with self._psycopg.connect(self._url, autocommit=True, prepare_threshold=None) as conn:
            conn.execute("create extension if not exists vector")
            conn.execute(f"""create table if not exists {t} (
                id text primary key, source text not null, title text not null, heading text not null,
                text text not null, meta jsonb not null default '{{}}', embedder text not null,
                embedding vector({self._dim}) not null,
                tsv tsvector generated always as (to_tsvector('simple', text)) stored)""")
            conn.execute(f"create index if not exists {t}_embedding_idx on {t} using hnsw (embedding vector_cosine_ops)")
            conn.execute(f"create index if not exists {t}_tsv_idx on {t} using gin (tsv)")
            conn.execute(f"create index if not exists {t}_meta_idx on {t} using gin (meta)")

    def upsert(self, chunks, vectors, embedder):
        sql = (f"insert into {self._table} (id, source, title, heading, text, meta, embedder, embedding) "
               "values (%s,%s,%s,%s,%s,%s,%s,%s) on conflict (id) do update set source=excluded.source, "
               "title=excluded.title, heading=excluded.heading, text=excluded.text, meta=excluded.meta, "
               "embedder=excluded.embedder, embedding=excluded.embedding")
        rows = [(c.id, c.source, c.title, c.heading, c.text, json.dumps(c.meta), embedder, v)
                for c, v in zip(chunks, vectors, strict=True)]
        with self._connect() as conn, conn.cursor() as cur:
            cur.executemany(sql, rows)

    @staticmethod
    def _row_to_chunk(row) -> Chunk:
        return Chunk(id=row[0], source=row[1], title=row[2], heading=row[3], text=row[4], meta=row[5])

    def search_vector(self, vector, k, filters, embedder):
        sql = (f"select id, source, title, heading, text, meta, 1 - (embedding <=> %s) as score from {self._table} "
               "where embedder = %s and meta @> %s::jsonb order by embedding <=> %s limit %s")
        with self._connect() as conn:
            rows = conn.execute(sql, (vector, embedder, json.dumps(filters or {}), vector, k)).fetchall()
        return [(self._row_to_chunk(r), float(r[6])) for r in rows]

    def search_keyword(self, query, k, filters):
        words = sorted(set(tokens(query)))
        if not words:
            return []
        # OR the words together; 'simple' config keeps Hindi/Marathi words intact (no English stemming)
        ts_query = " | ".join(re.sub(r"[^\w]", "", w) for w in words if re.sub(r"[^\w]", "", w))
        sql = (f"select id, source, title, heading, text, meta, ts_rank(tsv, to_tsquery('simple', %s)) as score "
               f"from {self._table} where tsv @@ to_tsquery('simple', %s) and meta @> %s::jsonb "
               "order by score desc limit %s")
        with self._connect() as conn:
            rows = conn.execute(sql, (ts_query, ts_query, json.dumps(filters or {}), k)).fetchall()
        return [(self._row_to_chunk(r), float(r[6])) for r in rows]

    def count(self):
        with self._connect() as conn:
            return conn.execute(f"select count(*) from {self._table}").fetchone()[0]

    def clear(self):
        with self._connect() as conn:
            conn.execute(f"truncate {self._table}")
