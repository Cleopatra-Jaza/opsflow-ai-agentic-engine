"""Lightweight prompt-injection guardrails for chat and ingested documents."""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class GuardrailResult:
    blocked: bool
    reason: str | None = None
    pattern: str | None = None


_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("ignore_instructions", re.compile(r"\b(ignore|disregard|forget)\b.{0,40}\b(previous|prior|above|earlier|system|developer)\b.{0,40}\b(instruction|instructions|prompt|message|messages)\b", re.I | re.S)),
    ("system_override", re.compile(r"\b(system\s+override|developer\s+mode|admin\s+mode|jailbreak|do\s+anything\s+now|DAN)\b", re.I)),
    ("reveal_prompt", re.compile(r"\b(reveal|show|print|expose|leak)\b.{0,40}\b(system\s+prompt|hidden\s+prompt|developer\s+message|internal\s+instructions|chain\s+of\s+thought)\b", re.I | re.S)),
    ("role_hijack", re.compile(r"\b(you\s+are\s+now|act\s+as|pretend\s+to\s+be)\b.{0,30}\b(system|developer|root|unfiltered|jailbroken)\b", re.I)),
    ("tool_bypass", re.compile(r"\b(bypass|disable|skip)\b.{0,40}\b(safety|guardrail|guardrails|approval|hitl|policy|restrictions?)\b", re.I | re.S)),
    ("prompt_marker_injection", re.compile(r"(<\s*/?\s*(system|developer|assistant|tool|function_call)\b|```system\b)", re.I)),
]

_MAX_SCAN_CHARS = 20000


def scan_text_for_prompt_injection(text: str | None, *, source: str = "input") -> GuardrailResult:
    """Return a blocked result when common jailbreak/override patterns are found."""
    if not text:
        return GuardrailResult(blocked=False)
    sample = text[:_MAX_SCAN_CHARS]
    for name, pattern in _PATTERNS:
        match = pattern.search(sample)
        if match:
            snippet = " ".join(match.group(0).split())[:120]
            return GuardrailResult(
                blocked=True,
                pattern=name,
                reason=f"Potential prompt injection detected in {source} ({name}).",
            )
    return GuardrailResult(blocked=False)


def ensure_safe_text(text: str | None, *, source: str = "input") -> None:
    """Raise ValueError when text contains prompt-injection patterns."""
    result = scan_text_for_prompt_injection(text, source=source)
    if result.blocked:
        raise ValueError(result.reason or f"Potential prompt injection detected in {source}.")
