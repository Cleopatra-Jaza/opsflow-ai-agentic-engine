"""PDF extraction and semantic chunking for RAG ingestion.

Uses pypdf for page-aware extraction and a lightweight sentence/paragraph-aware
splitter so chunks retain accurate page citations and section context.
"""

from __future__ import annotations

import io
import re
from typing import Iterable

from pypdf import PdfReader

from src.rag.schemas import ChunkMetadata, DocumentChunkCreate

_HEADING_NUMBERED_RE = re.compile(
    r"^(?:section\s+)?\d+(?:\.\d+)*[\).:\-]?\s+[A-Z].{2,}$",
    re.IGNORECASE,
)
_HEADING_UPPER_RE = re.compile(r"^[A-Z0-9][A-Z0-9\s/&\-]{4,}$")
_SENTENCE_END_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(\"'])")


def extract_and_chunk_pdf(
    file_bytes: bytes,
    filename: str,
    chunk_size: int = 800,
    chunk_overlap: int = 150,
) -> list[DocumentChunkCreate]:
    """Extract a PDF page-by-page and return chunk payloads with metadata.

    Args:
        file_bytes: Raw PDF bytes.
        filename: Original filename for metadata/citations.
        chunk_size: Target max characters per chunk.
        chunk_overlap: Character overlap between consecutive chunks on the same page.

    Returns:
        List of `DocumentChunkCreate` records ready for embedding/indexing.
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    if chunk_overlap < 0:
        raise ValueError("chunk_overlap must not be negative")
    if chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be smaller than chunk_size")

    reader = PdfReader(io.BytesIO(file_bytes))
    chunks: list[DocumentChunkCreate] = []
    active_header = ""
    chunk_index = 0

    for page_number, page in enumerate(reader.pages, start=1):
        page_text = (page.extract_text() or "").replace("\r\n", "\n").strip()
        if not page_text:
            continue

        lines = [line.strip() for line in page_text.split("\n") if line.strip()]
        page_header, body_lines = _extract_page_header(lines, active_header)
        if page_header:
            active_header = page_header

        body_text = "\n".join(body_lines).strip() or page_text
        for piece in _split_text_with_overlap(body_text, chunk_size=chunk_size, overlap=chunk_overlap):
            chunks.append(
                DocumentChunkCreate(
                    content=piece,
                    metadata=ChunkMetadata(
                        filename=filename,
                        page_number=page_number,
                        section_header=active_header,
                        chunk_index=chunk_index,
                    ),
                )
            )
            chunk_index += 1

    return chunks


def _extract_page_header(lines: list[str], current_header: str) -> tuple[str, list[str]]:
    """Detect a likely section header from the top of a page."""
    if not lines:
        return current_header, []

    header = current_header
    body_start = 0
    # Inspect first few non-empty lines to detect headings.
    for idx, line in enumerate(lines[:3]):
        if _looks_like_header(line):
            header = line.strip()
            body_start = idx + 1
            # Keep a short subheading with the main heading when present.
            if idx + 1 < len(lines) and _looks_like_subheading(lines[idx + 1]):
                header = f"{header} - {lines[idx + 1].strip()}"
                body_start = idx + 2
            break
    return header, lines[body_start:] if body_start < len(lines) else lines


def _looks_like_header(line: str) -> bool:
    text = line.strip()
    if len(text) < 4 or len(text) > 120:
        return False
    if text.endswith((".", ";")):
        return False
    if _HEADING_NUMBERED_RE.match(text):
        return True
    letters = [c for c in text if c.isalpha()]
    if not letters:
        return False
    upper_ratio = sum(1 for c in letters if c.isupper()) / len(letters)
    return bool(_HEADING_UPPER_RE.match(text)) and upper_ratio > 0.8


def _looks_like_subheading(line: str) -> bool:
    text = line.strip()
    if len(text) < 4 or len(text) > 120:
        return False
    if _looks_like_header(text):
        return False
    # Subheading heuristic: title-cased short line without sentence punctuation.
    return not text.endswith((".", ";", ":")) and len(text.split()) <= 10


def _split_text_with_overlap(text: str, *, chunk_size: int, overlap: int) -> list[str]:
    """Split text into overlapping chunks, preferring paragraph/sentence boundaries."""
    normalized = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not normalized:
        return []
    if len(normalized) <= chunk_size:
        return [normalized]

    units = _semantic_units(normalized)
    chunks: list[str] = []
    current = ""

    for unit in units:
        candidate = f"{current}\n\n{unit}".strip() if current else unit
        if len(candidate) <= chunk_size:
            current = candidate
            continue

        if current:
            chunks.append(current.strip())
            current = _overlap_tail(current, overlap)

        # If a single unit is too large, hard-wrap it with overlap.
        if len(unit) > chunk_size:
            chunks.extend(_hard_wrap(unit, chunk_size=chunk_size, overlap=overlap))
            current = _overlap_tail(chunks[-1], overlap) if chunks else ""
            continue

        candidate = f"{current}\n\n{unit}".strip() if current else unit
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            if current:
                chunks.append(current.strip())
            current = unit

    if current.strip():
        chunks.append(current.strip())

    # Deduplicate accidental identical neighbors caused by tiny overlap tails.
    deduped: list[str] = []
    for chunk in chunks:
        if not deduped or deduped[-1] != chunk:
            deduped.append(chunk)
    return deduped


def _semantic_units(text: str) -> list[str]:
    """Break text into paragraphs, then sentences for oversized paragraphs."""
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    units: list[str] = []
    for para in paragraphs:
        if len(para) <= 500:
            units.append(para)
            continue
        sentences = [s.strip() for s in _SENTENCE_END_RE.split(para) if s.strip()]
        units.extend(sentences or [para])
    return units or [text.strip()]


def _hard_wrap(text: str, *, chunk_size: int, overlap: int) -> list[str]:
    """Character-window wrap for oversized units, preserving overlap."""
    parts: list[str] = []
    start = 0
    step = max(1, chunk_size - overlap)
    while start < len(text):
        piece = text[start : start + chunk_size].strip()
        if piece:
            parts.append(piece)
        if start + chunk_size >= len(text):
            break
        start += step
    return parts


def _overlap_tail(text: str, overlap: int) -> str:
    if overlap <= 0 or not text:
        return ""
    tail = text[-overlap:].strip()
    # Prefer starting overlap at a sentence/word boundary when possible.
    boundary = max(tail.rfind(". "), tail.rfind("\n"), tail.rfind(" "))
    if boundary > 20:
        tail = tail[boundary + 1 :].strip()
    return tail
