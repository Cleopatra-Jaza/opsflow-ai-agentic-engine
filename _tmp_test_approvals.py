import asyncio
from langgraph.checkpoint.memory import MemorySaver
from langchain_core.messages import AIMessage
from src.agent import graph as graph_module
from src.api import agent_routes

class FakeModel:
    def __init__(self): self.calls=0
    def bind_tools(self, t): return self
    async def ainvoke(self, messages):
        self.calls += 1
        if self.calls == 1:
            return AIMessage(content="", tool_calls=[{"name":"issue_customer_refund","args":{"order_id":2002,"amount_usd":7500.0,"reason":"SLA downtime"},"id":"call-1","type":"tool_call"}])
        return AIMessage(content="done")

async def main():
    graph_module._get_model = lambda: FakeModel()
    g = graph_module.build_graph(checkpointer=MemorySaver())
    graph_module.set_graph(g)
    agent_routes._known_thread_ids.clear()
    agent_routes._register_thread("thread-hitl-1")
    config={"configurable":{"thread_id":"thread-hitl-1"}}
    await g.ainvoke({"messages":[("user","refund order 2002")]}, config=config)
    res = await agent_routes.list_approvals()
    print(res["count"])
    print(res["approvals"][0]["thread_id"])
    print(res["approvals"][0]["pending_actions"][0]["tool_name"])

asyncio.run(main())
