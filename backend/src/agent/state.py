"""Agent state definition for the LangGraph workflow."""

from __future__ import annotations

from typing import Annotated, Any, TypedDict

from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages


class AgentState(TypedDict, total=False):
    """Shared graph state for the OpsFlow agent.

    `messages` uses LangGraph's add_messages reducer so nodes append safely.
    """

    messages: Annotated[list[BaseMessage], add_messages]
    thread_id: str
    citations: list[dict[str, Any]]
    pending_approval: dict[str, Any] | None
    approval_status: str | None
    execution_trace: list[dict[str, Any]]
