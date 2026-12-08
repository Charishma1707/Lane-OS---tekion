"""Small data classes shared by every RAG step, so each file speaks the same language."""
from dataclasses import dataclass, field


@dataclass
class Document:
    """One file from the knowledge base, before it is split up."""
    source: str  # path relative to the knowledge folder, e.g. "manuals/brake-pad-wear.md"
    title: str
    body: str
    meta: dict = field(default_factory=dict)  # type, system, language ... used for filtering


@dataclass
class Chunk:
    """A small passage (a few sentences) that is embedded and searched."""
    id: str
    source: str
    title: str
    heading: str
    text: str
    meta: dict = field(default_factory=dict)


@dataclass
class Hit:
    """A search result: the chunk plus how it scored."""
    chunk: Chunk
    score: float = 0.0
    vector_rank: int | None = None  # position in the semantic ranking (None = not found that way)
    keyword_rank: int | None = None  # position in the keyword ranking
    snippet: str = ""  # compressed text shown to the user / sent to the LLM
