from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .agent import IncidentAgent
from .memory import IncidentMemory
from .presets import ALERT_PRESETS

memory_client: IncidentMemory | None = None
agent_engine: IncidentAgent | None = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global memory_client, agent_engine
    memory_client = IncidentMemory()
    await memory_client.ensure_bank()
    agent_engine = IncidentAgent(memory_client)
    try:
        yield
    finally:
        if agent_engine is not None:
            await agent_engine.close()
        if memory_client is not None:
            await memory_client.close()


app = FastAPI(title="IncidentOps API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    service: str = Field(..., min_length=1, max_length=80)
    severity: str = Field(default="SEV-2", max_length=16)
    alert_text: str = Field(..., min_length=5, max_length=4000)
    include_baseline: bool = True


class ResolveRequest(BaseModel):
    incident_id: Optional[str] = Field(default=None, max_length=64)
    service: str = Field(..., min_length=1, max_length=80)
    severity: str = Field(default="SEV-2", max_length=16)
    summary: str = Field(..., min_length=5, max_length=2000)
    root_cause: str = Field(..., min_length=3, max_length=2000)
    failed_attempts: str = Field(default="", max_length=2000)
    resolution: str = Field(..., min_length=3, max_length=2000)
    engineer: str = Field(default="On-Call Engineer", max_length=100)
    preferences_or_rule: str = Field(default="", max_length=1000)


@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "bank_id": memory_client.bank_id if memory_client else None,
    }


@app.get("/api/presets")
async def get_presets() -> dict:
    return {"presets": ALERT_PRESETS}


@app.post("/api/analyze")
async def analyze_incident(req: AnalyzeRequest) -> dict:
    if agent_engine is None:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    try:
        return await agent_engine.analyze(
            service=req.service.strip(),
            severity=req.severity.strip(),
            alert_text=req.alert_text.strip(),
            include_baseline=req.include_baseline,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/resolve")
async def resolve_incident(req: ResolveRequest) -> dict:
    if memory_client is None:
        raise HTTPException(status_code=503, detail="Memory client not initialized")

    inc_id = req.incident_id or f"INC-LIVE-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}"
    try:
        res = await memory_client.retain_incident(
            incident_id=inc_id,
            service=req.service.strip(),
            severity=req.severity.strip(),
            summary=req.summary.strip(),
            root_cause=req.root_cause.strip(),
            failed_attempts=req.failed_attempts.strip(),
            resolution=req.resolution.strip(),
            engineer=req.engineer.strip(),
            preferences_or_rule=req.preferences_or_rule.strip(),
        )
        return {"status": "retained", **res}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/memories")
async def list_memories(limit: int = 25) -> dict:
    if memory_client is None:
        raise HTTPException(status_code=503, detail="Memory client not initialized")
    try:
        items = await memory_client.list_recent_memories(limit=min(max(limit, 1), 100))
        return {"bank_id": memory_client.bank_id, "count": len(items), "items": items}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/favicon.ico", include_in_schema=False)
async def favicon() -> Response:
    return Response(status_code=204)


FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
