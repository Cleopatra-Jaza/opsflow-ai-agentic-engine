"""Unit tests for eval dataset and judge schema (no network)."""

from src.evals.dataset import GOLDEN_DATASET
from src.evals.judge import JudgeScores


def test_golden_dataset_has_six_cases_with_citations() -> None:
    assert len(GOLDEN_DATASET) == 6
    assert all(case.required_citations for case in GOLDEN_DATASET)
    assert all(case.ground_truth_context for case in GOLDEN_DATASET)
    assert {case.id for case in GOLDEN_DATASET} == {
        "refund-001", "refund-002", "fraud-001", "fraud-002", "sla-001", "comms-001"
    }


def test_judge_scores_schema_bounds() -> None:
    scores = JudgeScores(
        faithfulness=0.9,
        answer_relevance=0.8,
        context_recall=1.0,
        rationale="Grounded and relevant.",
    )
    assert 0.0 <= scores.faithfulness <= 1.0
    assert 0.0 <= scores.answer_relevance <= 1.0
    assert 0.0 <= scores.context_recall <= 1.0
