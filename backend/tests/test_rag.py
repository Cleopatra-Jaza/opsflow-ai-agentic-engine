"""RAG unit tests: PDF chunking/page preservation and RRF scoring."""

from __future__ import annotations

import io

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, NumberObject

from src.rag.chunker import extract_and_chunk_pdf
from src.rag.hybrid_search import _rrf_fuse


def _make_pdf(pages: list[str]) -> bytes:
    buf = io.BytesIO()
    writer = PdfWriter()
    for text in pages:
        content = DecodedStreamObject()
        body = (
            "BT /F1 11 Tf 54 740 Td ("
            + text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            + ") Tj ET"
        )
        content.set_data(body.encode("latin-1"))
        content[NameObject("/Length")] = NumberObject(len(content._data))
        page = writer.add_blank_page(width=612, height=792)
        page[NameObject("/Resources")] = DictionaryObject(
            {
                NameObject("/Font"): DictionaryObject(
                    {
                        NameObject("/F1"): DictionaryObject(
                            {
                                NameObject("/Type"): NameObject("/Font"),
                                NameObject("/Subtype"): NameObject("/Type1"),
                                NameObject("/BaseFont"): NameObject("/Helvetica"),
                            }
                        )
                    }
                )
            }
        )
        page[NameObject("/Contents")] = content
    writer.write(buf)
    return buf.getvalue()


def test_extract_and_chunk_pdf_preserves_page_numbers_and_headers() -> None:
    pdf = _make_pdf(
        [
            "1. Refund Policy\nEnterprise customers may request refunds within 30 days. Unused seats are refundable.",
            "2. SLA Policy\nUptime target is 99.9 percent for Enterprise plans. Credits apply below threshold.",
        ]
    )
    chunks = extract_and_chunk_pdf(pdf, filename="policy.pdf", chunk_size=120, chunk_overlap=20)

    assert len(chunks) >= 2
    assert chunks[0].metadata.filename == "policy.pdf"
    assert chunks[0].metadata.page_number == 1
    assert chunks[0].metadata.chunk_index == 0
    assert "[Page 1]" == f"[Page {chunks[0].metadata.page_number}]"
    assert any("Refund Policy" in c.metadata.section_header for c in chunks if c.metadata.page_number == 1)
    assert any(c.metadata.page_number == 2 for c in chunks)
    assert any("SLA Policy" in c.metadata.section_header for c in chunks if c.metadata.page_number == 2)


def test_extract_and_chunk_pdf_empty_returns_empty() -> None:
    buf = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    writer.write(buf)
    chunks = extract_and_chunk_pdf(buf.getvalue(), filename="empty.pdf")
    assert chunks == []


def test_rrf_fusion_combines_vector_and_bm25_ranks() -> None:
    vector_rows = [
        {"id": 1, "filename": "a.pdf", "page_number": 1, "section_header": "A", "content": "alpha", "vector_score": 0.91},
        {"id": 2, "filename": "a.pdf", "page_number": 2, "section_header": "B", "content": "beta", "vector_score": 0.80},
    ]
    keyword_rows = [
        {"id": 2, "filename": "a.pdf", "page_number": 2, "section_header": "B", "content": "beta", "bm25_score": 9.2},
        {"id": 3, "filename": "a.pdf", "page_number": 3, "section_header": "C", "content": "gamma", "bm25_score": 7.5},
    ]

    fused = _rrf_fuse(vector_rows=vector_rows, keyword_rows=keyword_rows)
    by_id = {row["id"]: row for row in fused}

    assert set(by_id.keys()) == {1, 2, 3}
    # id 2 appears in both lists (rank 2 vector, rank 1 keyword) so it should score highest.
    assert by_id[2]["rrf_score"] > by_id[1]["rrf_score"]
    assert by_id[2]["rrf_score"] > by_id[3]["rrf_score"]
    # Scores follow RRF formula 1/(60+rank).
    assert abs(by_id[1]["rrf_score"] - (1 / 61)) < 1e-9
    assert abs(by_id[3]["rrf_score"] - (1 / 62)) < 1e-9
    assert abs(by_id[2]["rrf_score"] - (1 / 62 + 1 / 61)) < 1e-9
