import asyncio, json, logging, sys
logging.disable(logging.CRITICAL)
from src.core.database import AsyncSessionLocal
from src.rag.hybrid_search import hybrid_retrieve
from src.rag.reranker import rerank_chunks

async def main():
    async with AsyncSessionLocal() as session:
        candidates = await hybrid_retrieve(session=session, query='SLA uptime credit tiers', top_k=12)
        ranked = rerank_chunks(query='SLA uptime credit tiers', chunks=candidates, top_n=4)
    rows = []
    for c in ranked:
        rows.append({'citation': c.citation, 'page': c.page_number, 'section': c.section_header, 'rrf': round(c.rrf_score,6), 'rerank': round(c.rerank_score,6), 'content': c.content[:220]})
    sys.stdout.write(json.dumps({'count': len(rows), 'rows': rows}, ensure_ascii=False))

asyncio.run(main())
