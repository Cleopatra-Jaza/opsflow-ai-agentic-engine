# syntax=docker/dockerfile:1
FROM python:3.11-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# System deps (minimal; psycopg/asyncpg wheels usually don't need build tools)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS builder
WORKDIR /app
COPY backend/pyproject.toml backend/README.md ./
COPY backend/src ./src
RUN python -m pip install --upgrade pip \
    && pip install --prefix=/install .

FROM base AS runtime
# Non-root user for production safety.
RUN useradd --create-home --uid 10001 appuser
WORKDIR /app

COPY --from=builder /install /usr/local
COPY --from=builder /app/src ./src
COPY backend/scripts ./scripts
COPY backend/data ./data
COPY backend/alembic ./alembic
COPY backend/alembic.ini ./alembic.ini

ENV PYTHONPATH=/app/src:/app
# Generate bundled demo policy PDF during build so fresh-clone builds work even
# if sample_docs PDFs are not present in the build context.
RUN python scripts/generate_sample_policy.py \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000
CMD ["sh", "-c", "python scripts/run_migrations.py && (test -f /app/data/sample_docs/Enterprise_Refund_and_SLA_Policy.pdf || python scripts/generate_sample_policy.py) && exec uvicorn src.main:app --host 0.0.0.0 --port 8000"]

