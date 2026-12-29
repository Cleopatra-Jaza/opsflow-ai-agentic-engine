"""Agent HITL interrupt/resume integration test using MemorySaver."""

from __future__ import annotations

import pytest
from langchain_core.messages import AIMessage
from langchain_core.tools import tool
from langgraph.checkpoint.memory import MemorySaver

from src.agent import graph as graph_module


class FakeToolCallModel:
    """Fake model that first requests a sensitive tool, then returns a final answer."""

    def __init__(self) -> None:
        self.calls = 0

    def bind_tools(self, _tools):
        return self

    async def ainvoke(self, _messages):
        self.calls += 1
        if self.calls == 1:
            return AIMessage(
                content="",
                tool_calls=[
                    {
                        "name": "issue_customer_refund",
                        "args": {"order_id": 2002, "amount_usd": 7500.0, "reason": "Policy-approved refund"},
                        "id": "call-refund-1",
                        "type": "tool_call",
                    }
                ],
            )
        return AIMessage(content="Refund issued after approval. Confirmation recorded.")


@pytest.mark.asyncio
async def test_sensitive_tool_triggers_hitl_interrupt_and_resumes(monkeypatch: pytest.MonkeyPatch) -> None:
    @tool("issue_customer_refund")
    async def fake_issue_customer_refund(order_id: int, amount_usd: float, reason: str) -> str:
        """Issue a refund for an order (SENSITIVE)."""
        return (
            f'{{"status":"refund_issued","order_id":{order_id},'
            f'"amount_usd":{amount_usd},"reason":"{reason}"}}'
        )

    @tool("send_customer_email")
    async def fake_send_customer_email(customer_email: str, subject: str, body: str) -> str:
        """Send an official customer email (SENSITIVE)."""
        return '{"status":"sent"}'

    @tool("lookup_customer_and_orders")
    async def fake_lookup(customer_identifier: str) -> str:
        """Lookup customer."""
        return '{"found":true}'

    @tool("search_company_policy")
    async def fake_policy(query: str) -> str:
        """Search policy."""
        return '{"results":[]}'

    fake_model = FakeToolCallModel()
    monkeypatch.setattr(graph_module, "_get_model", lambda: fake_model)
    monkeypatch.setattr(graph_module, "SAFE_TOOLS", [fake_lookup, fake_policy])
    monkeypatch.setattr(graph_module, "SENSITIVE_TOOLS", [fake_issue_customer_refund, fake_send_customer_email])
    monkeypatch.setattr(graph_module, "ALL_TOOLS", [fake_lookup, fake_policy, fake_issue_customer_refund, fake_send_customer_email])
    monkeypatch.setattr(graph_module, "SENSITIVE_TOOL_NAMES", {"issue_customer_refund", "send_customer_email"})

    checkpointer = MemorySaver()
    graph = graph_module.build_graph(checkpointer=checkpointer)

    config = {"configurable": {"thread_id": "hitl-test-thread"}}
    initial = {"messages": [("user", "Please refund order 2002 for $7500 due to policy-approved exception.")]}

    await graph.ainvoke(initial, config=config)
    state = await graph.aget_state(config)

    # Graph must pause before executing the sensitive tool node.
    assert "sensitive_tools" in list(state.next)
    last_ai = state.values["messages"][-1]
    assert getattr(last_ai, "tool_calls", None)
    assert last_ai.tool_calls[0]["name"] == "issue_customer_refund"

    # Resume after human approval.
    resumed = await graph.ainvoke(None, config=config)
    final_state = await graph.aget_state(config)

    assert final_state.next == ()
    messages = final_state.values["messages"]
    assert any(getattr(m, "type", "") == "tool" and getattr(m, "name", "") == "issue_customer_refund" for m in messages)
    assert any(getattr(m, "type", "") == "ai" and "Refund issued" in (getattr(m, "content", "") or "") for m in messages)
    assert isinstance(resumed, dict)
