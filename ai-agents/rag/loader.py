"""Step 1 - Document loader.

What it does   Reads Markdown/text files from a folder and separates the small metadata block
               (title, type, system, language) from the body text.
Input          A folder path.
Output         A list of `Document`.
Who calls it   `RagService.ingest()`.
Failure cases  Unreadable files are skipped with a warning. A file without metadata still loads
               (title = first heading or file name).
"""
import logging
from pathlib import Path

from rag.types import Document

log = logging.getLogger(__name__)
SUPPORTED = {".md", ".txt"}


def parse_front_matter(text: str) -> tuple[dict, str]:
    """Split '---\\nkey: value\\n---\\nbody' into ({key: value}, body). No YAML library needed.

    Common mistake: forgetting the closing '---'. In that case the whole text is treated as body.
    """
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    meta = {}
    for line in text[3:end].strip().splitlines():
        if ":" in line:
            key, _, value = line.partition(":")
            meta[key.strip()] = value.strip()
    return meta, text[end + 4:].lstrip("\n")


def load_documents(folder: Path) -> list[Document]:
    """Read every supported file under `folder` (recursively), in a stable order."""
    documents: list[Document] = []
    for path in sorted(folder.rglob("*")):
        if path.suffix.lower() not in SUPPORTED or not path.is_file():
            continue
        try:
            raw = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            log.warning("Skipping %s: %s", path, type(exc).__name__)
            continue
        meta, body = parse_front_matter(raw)
        source = path.relative_to(folder).as_posix()
        title = meta.pop("title", "") or _first_heading(body) or path.stem
        # The folder name (manuals, faq, sops ...) is useful metadata even when the file has none.
        meta.setdefault("folder", Path(source).parent.name)  # e.g. "faq", "manuals", "invoices"
        documents.append(Document(source=source, title=title, body=body, meta=meta))
    return documents


def _first_heading(body: str) -> str:
    for line in body.splitlines():
        if line.startswith("#"):
            return line.lstrip("# ").strip()
    return ""
