"""Step 2 - Chunking.

Why           Search works best on small passages. A whole manual mixes many topics, so its vector is blurry.
What it does  Splits a document at its headings, then packs paragraphs into chunks of about `max_chars`.
              Each chunk starts with "Title > Heading" so it still makes sense when read alone.
Input         A `Document`.
Output        A list of `Chunk` (ids are stable, so re-ingesting the same file updates instead of duplicating).
Common mistake  Chunks that are too big (vague search) or too small (no context). 700 characters is a good start.
"""
import hashlib
import re

from rag.types import Chunk, Document

HEADING = re.compile(r"^(#{1,4})\s+(.*)$")


def _sections(body: str) -> list[tuple[str, list[str]]]:
    """Return [(heading, [paragraph, ...])]. Table rows and list items stay with their paragraph."""
    sections: list[tuple[str, list[str]]] = []
    heading, paragraph, paragraphs = "", [], []

    def flush_paragraph() -> None:
        if paragraph:
            paragraphs.append("\n".join(paragraph))
            paragraph.clear()

    for line in body.splitlines():
        match = HEADING.match(line)
        if match:
            flush_paragraph()
            if paragraphs:
                sections.append((heading, paragraphs.copy()))
                paragraphs.clear()
            heading = match.group(2).strip()
        elif not line.strip():
            flush_paragraph()
        else:
            paragraph.append(line)
    flush_paragraph()
    if paragraphs:
        sections.append((heading, paragraphs))
    return sections


def chunk_document(doc: Document, max_chars: int = 700) -> list[Chunk]:
    """Split a document into passages of at most `max_chars`, keeping each section heading."""
    chunks: list[Chunk] = []
    for heading, paragraphs in _sections(doc.body):
        current: list[str] = []
        size = 0
        for paragraph in paragraphs:
            # A single huge paragraph (a long table) is split by lines so nothing exceeds the limit by much.
            pieces = [paragraph] if len(paragraph) <= max_chars else _split_lines(paragraph, max_chars)
            for piece in pieces:
                if current and size + len(piece) > max_chars:
                    chunks.append(_make(doc, heading, current, len(chunks)))
                    current, size = [], 0
                current.append(piece)
                size += len(piece)
        if current:
            chunks.append(_make(doc, heading, current, len(chunks)))
    return chunks


def _split_lines(text: str, max_chars: int) -> list[str]:
    pieces, current = [], ""
    for line in text.splitlines():
        if current and len(current) + len(line) > max_chars:
            pieces.append(current)
            current = ""
        current += ("\n" if current else "") + line
    if current:
        pieces.append(current)
    return pieces


def _make(doc: Document, heading: str, parts: list[str], index: int) -> Chunk:
    label = f"{doc.title} > {heading}" if heading else doc.title
    chunk_id = hashlib.sha1(f"{doc.source}#{index}".encode()).hexdigest()[:16]
    meta = {**doc.meta, "source": doc.source}
    return Chunk(id=chunk_id, source=doc.source, title=doc.title, heading=heading,
                 text=f"{label}\n" + "\n\n".join(parts), meta=meta)
