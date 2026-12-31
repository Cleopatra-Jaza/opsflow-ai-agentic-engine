"""Unit tests for PDF extraction/chunking."""

from pypdf import PdfWriter

from src.rag.chunker import extract_and_chunk_pdf


def _make_pdf(pages: list[str]) -> bytes:
    writer = PdfWriter()
    for _text in pages:
        page = writer.add_blank_page(width=612, height=792)
        # pypdf low-level text injection isn't needed for chunker test; use simple pages via writer.
        # Instead create a minimal PDF with text objects.
    import io

    # Build a minimal PDF with extractable text using the project generator primitives.
    from pypdf.generic import (
        DecodedStreamObject,
        DictionaryObject,
        NameObject,
        NumberObject,
    )

    buf = io.BytesIO()
    w = PdfWriter()
    for _text in pages:
        content = DecodedStreamObject()
        body = "BT /F1 11 Tf 54 740 Td (" + _text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ") Tj ET"
        content.set_data(body.encode("latin-1"))
        content[NameObject("/Length")] = NumberObject(len(content._data))
        page = w.add_blank_page(width=612, height=792)
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({
                NameObject("/F1"): DictionaryObject({
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                })
            })
        })
        page[NameObject("/Contents")] = content
    w.write(buf)
    return buf.getvalue()


def test_extract_and_chunk_pdf_returns_page_metadata() -> None:
    pdf = _make_pdf([
        "1. Refund Policy\nEnterprise customers may request refunds within 30 days.",
        "2. SLA Policy\nUptime target is 99.9 percent for Enterprise plans.",
    ])
    chunks = extract_and_chunk_pdf(pdf, filename="policy.pdf", chunk_size=120, chunk_overlap=20)

    assert len(chunks) >= 2
    assert chunks[0].metadata.filename == "policy.pdf"
    assert chunks[0].metadata.page_number == 1
    assert chunks[0].metadata.chunk_index == 0
    assert "Refund" in (chunks[0].metadata.section_header or chunks[0].content)
    assert any(c.metadata.page_number == 2 for c in chunks)


def test_extract_and_chunk_pdf_empty_returns_empty() -> None:
    import io

    from pypdf import PdfWriter
    buf = io.BytesIO()
    w = PdfWriter()
    w.add_blank_page(width=612, height=792)
    w.write(buf)
    chunks = extract_and_chunk_pdf(buf.getvalue(), filename="empty.pdf")
    assert chunks == []



