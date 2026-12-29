# OpsFlow Backend

FastAPI + LangGraph backend for the OpsFlow AI Agentic Engine (Gemini via Google AI Studio).

## Development

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
uvicorn src.main:app --reload
```

Set `GOOGLE_API_KEY` in the root `.env` before running LLM/embedding flows. See the repository root `README.md` for full setup instructions.
