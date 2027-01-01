"""LangGraph agent graph with Gemini, tool routing, and HITL interrupt gate."""

from __future__ import annotations

from typing import Any, Literal

from langchain_core.messages import AIMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.graph import END, START, StateGraph
from langgraph.prebuilt import ToolNode

from src.agent.state import AgentState
from src.agent.tools import ALL_TOOLS, SAFE_TOOLS, SENSITIVE_TOOL_NAMES, SENSITIVE_TOOLS  # noqa: F401
from src.core.config import get_settings
from src.core.logging import get_logger
from src.core.retry import async_call_with_retry

logger = get_logger(__name__)

SYSTEM_PROMPT = """You are OpsFlow, an enterprise operations AI assistant.

You help with customer/order lookups, policy questions, refunds, and customer communications.

MANDATORY RULES:
1. Before calling any refund or email tool, you MUST first:
   - look up the relevant customer and order records using `lookup_customer_and_orders`, and
   - check the relevant company policy using `search_company_policy`.
2. When answering policy questions, include exact citations like [Page X] and mention the section header when available.
3. Never issue a refund or send an email without confirming the policy allows it and the order/customer context is verified.
4. For refunds: verify order exists, check refund eligibility, confirm amount, and apply policy (refunds > $500 require human approval per policy; the system will also enforce an approval gate).
5. If information is missing (customer identifier, order id, amount, reason, email content), ask a concise clarifying question.
6. Be factual and concise. Do not fabricate policy, customer, or order data.
7. Prefer using tools over guessing. If no policy evidence is found, say so clearly.
8. Use plain text only for formatting/math/comparisons. Do NOT use LaTeX or Markdown math delimiters. Write comparisons as >= and <=, currency as $500, and percentages as 99.9%.
"""

_graph = None


def _get_model() -> ChatGoogleGenerativeAI:
    settings = get_settings()
    model = ChatGoogleGenerativeAI(
        model=settings.llm_model,
        google_api_key=settings.google_api_key,
        temperature=0.1,
    )
    return model.bind_tools(ALL_TOOLS)


async def agent_node(state: AgentState) -> dict[str, Any]:
    """Call the LLM with bound tools."""
    model = _get_model()
    messages = [SystemMessage(content=SYSTEM_PROMPT), *state.get("messages", [])]
    response: AIMessage = await async_call_with_retry(model.ainvoke, messages)
    return {"messages": [response]}


def route_after_agent(state: AgentState) -> Literal["safe_tools", "sensitive_tools", "__end__"]:
    """Route tool calls to safe or sensitive tool node; end when no tools requested."""
    messages = state.get("messages", [])
    if not messages:
        return "__end__"
    last = messages[-1]
    tool_calls = getattr(last, "tool_calls", None) or []
    if not tool_calls:
        return "__end__"

    for call in tool_calls:
        name = (call.get("name") or "").strip()
        if name in SENSITIVE_TOOL_NAMES:
            logger.info("agent.route.sensitive", tool=name)
            return "sensitive_tools"

    logger.info("agent.route.safe", tools=[c.get("name") for c in tool_calls])
    return "safe_tools"


def build_graph(*, checkpointer: Any = None):
    """Build and compile the OpsFlow agent graph."""
    graph = StateGraph(AgentState)
    graph.add_node("agent_node", agent_node)
    graph.add_node("safe_tools", ToolNode(SAFE_TOOLS))
    # Include all tools in sensitive node so mixed calls (rare) are executable;
    # the node name is the HITL interrupt gate.
    graph.add_node("sensitive_tools", ToolNode(ALL_TOOLS))

    graph.add_edge(START, "agent_node")
    graph.add_conditional_edges(
        "agent_node",
        route_after_agent,
        {"safe_tools": "safe_tools", "sensitive_tools": "sensitive_tools", "__end__": END},
    )
    graph.add_edge("safe_tools", "agent_node")
    graph.add_edge("sensitive_tools", "agent_node")

    compiled = graph.compile(
        checkpointer=checkpointer,
        interrupt_before=["sensitive_tools"],
    )
    logger.info("agent.graph.compiled", interrupt_before=["sensitive_tools"], has_checkpointer=checkpointer is not None)
    return compiled


def set_graph(graph: Any) -> None:
    global _graph
    _graph = graph


def get_graph():
    if _graph is None:
        raise RuntimeError("Agent graph is not initialized. Initialize it during app startup.")
    return _graph




