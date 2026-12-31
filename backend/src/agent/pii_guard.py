"""Lightweight regex-based PII redaction for incoming user messages.

Redacts common PII patterns before text is sent to Gemini / LLM providers.
"""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class PiiRedactionResult:
    text: str
    counts: dict[str, int]

    @property
    def total(self) -> int:
        return sum(self.counts.values())


_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
# US/international-ish phone numbers (conservative; avoids simple order IDs by requiring separators/length)
_PHONE_RE = re.compile(
    r"(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{2,4}(?!\w)"
)
_SSN_RE = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
# Card numbers (13-19 digits with spaces/dashes). Validated by Luhn to reduce false positives.
_CARD_RE = re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)")


def _luhn_valid(digits: str) -> bool:
    if not digits.isdigit() or not (13 <= len(digits) <= 19):
        return False
    total = 0
    parity = len(digits) % 2
    for i, ch in enumerate(digits):
        d = ord(ch) - 48
        if i % 2 == parity:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _looks_like_phone(candidate: str) -> bool:
    digits = re.sub(r"\D", "", candidate)
    # avoid redacting plain integers like order IDs / amounts
    if len(digits) < 10 or len(digits) > 15:
        return False
    # require at least one separator/+/( ) to reduce false positives
    return bool(re.search(r"[+\-()\s.]", candidate))


def redact_pii(text: str) -> PiiRedactionResult:
    """Return text with common PII redacted and per-type counts."""
    redacted = text or ""
    counts = {"email": 0, "phone": 0, "card": 0, "ssn": 0}

    redacted, n = _EMAIL_RE.subn("[EMAIL_REDACTED]", redacted)
    counts["email"] += n

    redacted, n = _SSN_RE.subn("[SSN_REDACTED]", redacted)
    counts["ssn"] += n

    def _card_repl(match: re.Match[str]) -> str:
        candidate = match.group(0)
        digits = re.sub(r"\D", "", candidate)
        if _luhn_valid(digits):
            counts["card"] += 1
            return "[CARD_REDACTED]"
        return candidate

    redacted = _CARD_RE.sub(_card_repl, redacted)

    def _phone_repl(match: re.Match[str]) -> str:
        candidate = match.group(0)
        # don't mask card-like digit runs that failed Luhn but are clearly dense numbers
        digits = re.sub(r"\D", "", candidate)
        if 13 <= len(digits) <= 19 and " " not in candidate and "-" not in candidate:
            return candidate
        if _looks_like_phone(candidate):
            counts["phone"] += 1
            return "[PHONE_REDACTED]"
        return candidate

    redacted = _PHONE_RE.sub(_phone_repl, redacted)
    return PiiRedactionResult(text=redacted, counts=counts)
