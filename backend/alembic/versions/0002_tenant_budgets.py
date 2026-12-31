"""Add tenant_budgets table for FinOps budget circuit breaker.

Revision ID: 0002_tenant_budgets
Revises: 0001_initial_opsflow
Create Date: 2026-12-31 15:22:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0002_tenant_budgets"
down_revision = "0001_initial_opsflow"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tenant_budgets",
        sa.Column("tenant_id", sa.String(length=64), primary_key=True),
        sa.Column("monthly_budget_usd", sa.Float(), nullable=False, server_default="10"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("tenant_budgets")
