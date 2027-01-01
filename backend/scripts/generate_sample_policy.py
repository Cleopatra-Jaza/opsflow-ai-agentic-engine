"""Generate a realistic Enterprise Refund & SLA Policy PDF for demo ingestion.

This script uses only pypdf (already a project dependency) to write a simple,
readable multi-page PDF with Helvetica text.
"""

from __future__ import annotations

from pathlib import Path

from pypdf import PageObject, PdfWriter
from pypdf.generic import (
    ArrayObject,
    DecodedStreamObject,
    DictionaryObject,
    NameObject,
    NumberObject,
)

PAGE_WIDTH = 612  # US Letter
PAGE_HEIGHT = 792
MARGIN_X = 54
TOP_Y = 740
FONT_SIZE = 11
LINE_HEIGHT = 14


PAGES: list[list[str]] = [
    [
        "ENTERPRISE REFUND AND SLA POLICY",
        "Document ID: OPS-POL-2026-001 | Effective: 2026-01-01 | Owner: Finance & Customer Operations",
        "",
        "1. Refund Policy Overview",
        "This policy defines refund eligibility, approval requirements, and timelines for OpsFlow",
        "subscription customers. Refund requests must include account ID, invoice number,",
        "business justification, and the requested refund amount in USD.",
        "",
        "2. Tiered Refund Eligibility (Subscription Plans)",
        "Enterprise Tier:",
        "- Eligible for prorated refunds within 30 calendar days of invoice date.",
        "- Unused seats are refundable when removed during the same billing cycle.",
        "- Contract minimum commitments are non-refundable unless a service-level breach is confirmed.",
        "- Data export support is included during the refund review period.",
        "",
        "Pro Tier:",
        "- Eligible for prorated refunds within 30 calendar days of initial purchase or renewal.",
        "- Unused seats may be credited to the next invoice; cash refunds require manager review.",
        "- Add-on overage charges are non-refundable after usage is incurred.",
        "",
        "Starter Tier:",
        "- Refund requests accepted within 14 calendar days of purchase (first-time customers only).",
        "- No refunds after 14 days except where required by applicable law.",
        "- Unused seats are not refundable on monthly Starter plans.",
        "",
        "3. Non-Refundable Items",
        "- Professional services, onboarding packages, and custom integration work.",
        "- Third-party pass-through fees and taxes already remitted.",
        "- Accounts terminated for material policy violation or fraud.",
    ],
    [
        "4. Fraud and Dispute Escalation Rules",
        "OpsFlow applies fraud-prevention controls to protect customers and the company.",
        "All refund requests are screened for identity verification, payment anomalies,",
        "chargeback history, and unusual account activity before approval.",
        "",
        "4.1 Mandatory Human-in-the-Loop (HITL) Approval",
        "- Any single refund greater than $500 USD requires Human-in-the-Loop manager approval.",
        "- Refunds greater than $5,000 USD require Finance Director approval plus HITL manager sign-off.",
        "- Bulk refunds (3+ invoices for one account in 7 days) require HITL fraud review.",
        "- Agent-initiated refund actions MUST pause and create an approval ticket before execution.",
        "",
        "4.2 Fraud Indicators",
        "- Mismatched billing identity or unverified payment method changes within 24 hours.",
        "- Repeated refund requests across related accounts or shared devices.",
        "- Disputed invoices previously marked as delivered and accepted.",
        "- Evidence of account takeover or compromised credentials.",
        "",
        "4.3 Escalation SLA",
        "- High-risk cases: escalate to Fraud Operations within 1 business hour.",
        "- Manager HITL decision target: within 4 business hours for Enterprise customers.",
        "- Customer notification must include case ID, status, and next action timestamp.",
        "- All escalation decisions are recorded in the immutable audit log.",
    ],
    [
        "5. Enterprise SLA and Uptime Credits",
        "OpsFlow Enterprise plans include a 99.9% monthly uptime Service Level Agreement (SLA).",
        "Uptime is measured per calendar month excluding scheduled maintenance windows announced",
        "at least 48 hours in advance.",
        "",
        "5.1 Uptime Credit Calculation (Automated)",
        "- Monthly Uptime >= 99.9%: no credit.",
        "- Monthly Uptime < 99.9% and >= 99.0%: 10% service credit of monthly subscription fee.",
        "- Monthly Uptime < 99.0% and >= 95.0%: 25% service credit of monthly subscription fee.",
        "- Monthly Uptime < 95.0%: 50% service credit of monthly subscription fee.",
        "",
        "5.2 Credit Rules",
        "- Credits are applied to future invoices and are not cash refunds by default.",
        "- Customer must submit an SLA credit request within 30 days after month end.",
        "- Automated credit calculation uses monitored availability data and incident records.",
        "- Credits exclude downtime caused by customer network, third-party outages, or misuse.",
        "",
        "5.3 Enterprise Support Response Targets",
        "- Severity 1 (critical outage): response within 30 minutes, 24x7.",
        "- Severity 2 (major degradation): response within 2 business hours.",
        "- Severity 3 (minor issue): response within 1 business day.",
    ],
    [
        "6. Customer Communication and Compliance Standards",
        "OpsFlow communicates refund, dispute, and SLA decisions clearly and consistently.",
        "All customer-facing messages must include the case reference ID and policy basis.",
        "",
        "6.1 Communication Standards",
        "- Acknowledge receipt of refund/SLA requests within 1 business day.",
        "- Provide plain-language explanations of eligibility, required evidence, and timelines.",
        "- Do not promise outcomes before verification and required HITL approvals are complete.",
        "- Use secure channels for sharing invoices, account identifiers, or dispute evidence.",
        "",
        "6.2 Compliance and Recordkeeping",
        "- Retain refund, dispute, and SLA records for 7 years per compliance policy.",
        "- Store approval evidence (manager identity, timestamp, decision) in AuditLog records.",
        "- Protect PII and payment data according to least-privilege access controls.",
        "- Automated agent actions must be explainable and traceable to policy sections.",
        "",
        "7. Policy Administration",
        "- Policy owner: Finance & Customer Operations.",
        "- Legal review cycle: semi-annual or upon material regulatory change.",
        "- Exceptions require written approval from Finance Director and Compliance Officer.",
        "- For questions, contact policy-ops@opsflow.example.",
    ],
]


def _escape_pdf_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_page(lines: list[str]) -> PageObject:
    content = DecodedStreamObject()
    content.set_data(_build_text_stream(lines))
    content[NameObject("/Length")] = NumberObject(len(content._data))

    resources = DictionaryObject()
    resources[NameObject("/Font")] = DictionaryObject(
        {NameObject("/F1"): DictionaryObject({
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        })}
    )

    page = PageObject()
    page[NameObject("/Type")] = NameObject("/Page")
    page[NameObject("/MediaBox")] = ArrayObject(
        [NumberObject(0), NumberObject(0), NumberObject(PAGE_WIDTH), NumberObject(PAGE_HEIGHT)]
    )
    page[NameObject("/Resources")] = resources
    page[NameObject("/Contents")] = content
    return page


def _build_text_stream(lines: list[str]) -> bytes:
    parts = ["BT", f"/F1 {FONT_SIZE} Tf", f"{LINE_HEIGHT} TL", f"{MARGIN_X} {TOP_Y} Td"]
    for i, line in enumerate(lines):
        safe = _escape_pdf_text(line)
        if i == 0:
            parts.append(f"({safe}) Tj")
        else:
            parts.append("T*")
            parts.append(f"({safe}) Tj")
    parts.append("ET")
    return "\n".join(parts).encode("latin-1", errors="replace")


def generate_pdf(output_path: Path) -> Path:
    writer = PdfWriter()
    for lines in PAGES:
        writer.add_page(_build_page(lines))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as f:
        writer.write(f)
    return output_path


def main() -> None:
    script_dir = Path(__file__).resolve().parent
    backend_root = script_dir.parent
    # Support both layouts:
    # - repo:    <repo>/backend/scripts/generate_sample_policy.py
    # - docker:  /app/scripts/generate_sample_policy.py (+ /app/data)
    if (backend_root / "data").exists() or backend_root.name == "backend":
        output = backend_root / "data" / "sample_docs" / "Enterprise_Refund_and_SLA_Policy.pdf"
    else:
        output = script_dir / "data" / "sample_docs" / "Enterprise_Refund_and_SLA_Policy.pdf"
    path = generate_pdf(output)
    print(f"Generated: {path}")


if __name__ == "__main__":
    main()
