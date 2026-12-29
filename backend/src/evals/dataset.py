"""Golden evaluation dataset for the Enterprise Refund & SLA Policy RAG pipeline."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(slots=True)
class GoldenEvalCase:
    """A single golden RAG evaluation case."""

    id: str
    question: str
    expected_answer: str
    required_citations: list[str]
    ground_truth_context: str
    category: str = "policy_rag"
    metadata: dict[str, str] = field(default_factory=dict)


GOLDEN_DATASET: list[GoldenEvalCase] = [
    GoldenEvalCase(
        id="refund-001",
        question="What is the refund window for Enterprise tier customers and are unused seats refundable?",
        expected_answer=(
            "Enterprise tier customers are eligible for prorated refunds within 30 calendar days of the invoice date. "
            "Unused seats are refundable when removed during the same billing cycle."
        ),
        required_citations=["[Page 1]"],
        ground_truth_context=(
            "Enterprise Tier: Eligible for prorated refunds within 30 calendar days of invoice date. "
            "Unused seats are refundable when removed during the same billing cycle."
        ),
        metadata={"section": "Tiered Refund Eligibility"},
    ),
    GoldenEvalCase(
        id="refund-002",
        question="How does the Starter tier refund policy differ from Enterprise?",
        expected_answer=(
            "Starter tier refund requests are accepted within 14 calendar days of purchase for first-time customers only, "
            "with no refunds after 14 days except where required by law, and unused seats are not refundable on monthly plans. "
            "Enterprise allows prorated refunds within 30 calendar days and allows unused seat refunds in the same billing cycle."
        ),
        required_citations=["[Page 1]"],
        ground_truth_context=(
            "Starter Tier: Refund requests accepted within 14 calendar days of purchase (first-time customers only). "
            "No refunds after 14 days except where required by applicable law. Unused seats are not refundable on monthly Starter plans."
        ),
        metadata={"section": "Tiered Refund Eligibility"},
    ),
    GoldenEvalCase(
        id="fraud-001",
        question="When is human-in-the-loop manager approval required for a refund?",
        expected_answer=(
            "Any single refund greater than $500 USD requires Human-in-the-Loop manager approval. "
            "Refunds greater than $5,000 USD require Finance Director approval plus HITL manager sign-off, "
            "and bulk refunds (3+ invoices for one account in 7 days) require HITL fraud review."
        ),
        required_citations=["[Page 2]"],
        ground_truth_context=(
            "Any single refund greater than $500 USD requires Human-in-the-Loop manager approval. "
            "Refunds greater than $5,000 USD require Finance Director approval plus HITL manager sign-off."
        ),
        metadata={"section": "Fraud and Dispute Escalation Rules"},
    ),
    GoldenEvalCase(
        id="fraud-002",
        question="What is the escalation SLA for high-risk fraud cases and Enterprise HITL decisions?",
        expected_answer=(
            "High-risk cases must be escalated to Fraud Operations within 1 business hour. "
            "Manager HITL decision target is within 4 business hours for Enterprise customers."
        ),
        required_citations=["[Page 2]"],
        ground_truth_context=(
            "High-risk cases: escalate to Fraud Operations within 1 business hour. "
            "Manager HITL decision target: within 4 business hours for Enterprise customers."
        ),
        metadata={"section": "Escalation SLA"},
    ),
    GoldenEvalCase(
        id="sla-001",
        question="What uptime credits apply when monthly uptime is below 99.0% but at least 95.0%?",
        expected_answer=(
            "When monthly uptime is below 99.0% and at least 95.0%, the customer receives a 25% service credit "
            "of the monthly subscription fee."
        ),
        required_citations=["[Page 3]"],
        ground_truth_context=(
            "Monthly Uptime < 99.0% and >= 95.0%: 25% service credit of monthly subscription fee."
        ),
        metadata={"section": "Enterprise SLA and Uptime Credits"},
    ),
    GoldenEvalCase(
        id="comms-001",
        question="What are the customer communication and recordkeeping requirements for refund or SLA decisions?",
        expected_answer=(
            "OpsFlow must acknowledge receipt within 1 business day, provide plain-language explanations with case reference ID and policy basis, "
            "avoid promising outcomes before verification/HITL approvals, use secure channels, retain records for 7 years, and store approval evidence in AuditLog records."
        ),
        required_citations=["[Page 4]"],
        ground_truth_context=(
            "Acknowledge receipt of refund/SLA requests within 1 business day. "
            "All customer-facing messages must include the case reference ID and policy basis. "
            "Retain refund, dispute, and SLA records for 7 years per compliance policy. "
            "Store approval evidence (manager identity, timestamp, decision) in AuditLog records."
        ),
        metadata={"section": "Customer Communication and Compliance Standards"},
    ),
]
