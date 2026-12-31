"""LLM-as-a-Judge evaluator for RAG answers (Gemini, deterministic)."""

from __future__ import annotations

from pydantic import BaseModel, Field
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.prompts import ChatPromptTemplate

from src.core.config import get_settings
from src.core.retry import async_call_with_retry
from src.core.logging import get_logger
from src.evals.dataset import GoldenEvalCase

logger = get_logger(__name__)


class JudgeScores(BaseModel):
    """Structured evaluation scores for a RAG answer."""

    faithfulness: float = Field(..., ge=0.0, le=1.0, description="Is the answer grounded in the provided context?")
    answer_relevance: float = Field(..., ge=0.0, le=1.0, description="Does the answer address the question?")
    context_recall: float = Field(..., ge=0.0, le=1.0, description="Does retrieved context contain the ground-truth facts?")
    rationale: str = Field(default="", description="Brief scoring rationale.")


JUDGE_PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are a strict evaluation judge for a RAG system. "
            "Score the model answer using only the provided question, retrieved context, ground truth context, and expected answer. "
            "Return scores from 0.0 to 1.0.\n"
            "- Faithfulness: 1.0 if the answer is fully supported by retrieved context; penalize hallucinations/unsupported claims.\n"
            "- Answer Relevance: 1.0 if the answer directly and completely addresses the question.\n"
            "- Context Recall: 1.0 if retrieved context contains the key facts from the ground truth context needed to answer.\n"
            "Be deterministic and conservative.",
        ),
        (
            "human",
            "Question:\n{question}\n\n"
            "Expected answer:\n{expected_answer}\n\n"
            "Ground truth context:\n{ground_truth_context}\n\n"
            "Retrieved context:\n{retrieved_context}\n\n"
            "Model answer:\n{model_answer}\n\n"
            "Required citations: {required_citations}\n"
            "If required citations are missing from the answer/context evidence, reduce Faithfulness/Answer Relevance accordingly.",
        ),
    ]
)


async def judge_answer(
    case: GoldenEvalCase,
    *,
    model_answer: str,
    retrieved_context: str,
) -> JudgeScores:
    """Score a RAG answer using Gemini as a deterministic structured judge."""
    settings = get_settings()
    llm = ChatGoogleGenerativeAI(
        model=settings.llm_model,
        google_api_key=settings.google_api_key,
        temperature=0.0,
    )
    structured = llm.with_structured_output(JudgeScores)
    chain = JUDGE_PROMPT | structured
    result: JudgeScores = await async_call_with_retry(chain.ainvoke,
        {
            "question": case.question,
            "expected_answer": case.expected_answer,
            "ground_truth_context": case.ground_truth_context,
            "retrieved_context": retrieved_context,
            "model_answer": model_answer,
            "required_citations": ", ".join(case.required_citations),
        }
    )
    logger.info(
        "eval.judge.scored",
        case_id=case.id,
        faithfulness=result.faithfulness,
        answer_relevance=result.answer_relevance,
        context_recall=result.context_recall,
    )
    return result

