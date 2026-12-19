from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from hindsight_client import Hindsight

from .config import settings

BANK_MISSION = (
    "Remember production incidents, error signatures, failed vs successful "
    "remediations, service dependencies, and on-call team preferences to "
    "accelerate future incident triage."
)


class IncidentMemory:
    """Async wrapper around the Hindsight SDK for incident retain, recall, and reflect."""

    def __init__(self) -> None:
        if not settings.hindsight_api_key:
            raise RuntimeError("HINDSIGHT_API_KEY is not configured in .env")
        self.bank_id = settings.hindsight_bank_id
        self.client = Hindsight(
            base_url=settings.hindsight_base_url,
            api_key=settings.hindsight_api_key,
        )

    async def ensure_bank(self) -> None:
        await self.client.acreate_bank(
            bank_id=self.bank_id,
            name="IncidentOps Production Memory",
            mission=BANK_MISSION,
            enable_observations=True,
        )

    async def close(self) -> None:
        await self.client.aclose()

    async def retain_incident(
        self,
        *,
        incident_id: str,
        service: str,
        severity: str,
        summary: str,
        root_cause: str,
        failed_attempts: str,
        resolution: str,
        engineer: str,
        preferences_or_rule: str = "",
        timestamp: str | None = None,
    ) -> dict[str, Any]:
        ts = timestamp or datetime.now(timezone.utc).isoformat()
        parts = [
            f"Incident {incident_id} on service `{service}` (severity: {severity}, date: {ts}).",
            f"Symptoms: {summary}",
            f"Root cause: {root_cause}",
        ]
        if failed_attempts:
            parts.append(f"What DID NOT work (avoid repeating): {failed_attempts}")
        parts.append(f"Verified fix: {resolution}")
        if preferences_or_rule:
            parts.append(f"Team rule / preference ({engineer}): {preferences_or_rule}")
        else:
            parts.append(f"Resolved by: {engineer}")

        content = "\n".join(parts)
        tags = [f"service:{service}", f"severity:{severity.lower()}"]

        resp = await self.client.aretain(
            bank_id=self.bank_id,
            content=content,
            timestamp=ts,
            context=f"Production incident post-mortem for {service}",
            document_id=incident_id,
            metadata={
                "incident_id": incident_id,
                "service": service,
                "severity": severity,
                "engineer": engineer,
            },
            tags=tags,
        )
        return {
            "success": getattr(resp, "success", True),
            "document_id": incident_id,
            "items_count": getattr(resp, "items_count", None),
        }

    async def recall_context(
        self, *, query: str, service: str | None = None, max_tokens: int = 2400
    ) -> list[dict[str, Any]]:
        tags = [f"service:{service}"] if service else None
        resp = await self.client.arecall(
            bank_id=self.bank_id,
            query=query,
            max_tokens=max_tokens,
            budget="mid",
            tags=tags,
            tags_match="any",
            prefer_observations=True,
        )
        results = getattr(resp, "results", None) or []

        memories: list[dict[str, Any]] = []
        for item in results[:8]:
            memories.append(
                {
                    "id": str(getattr(item, "id", "")),
                    "text": getattr(item, "text", str(item)),
                    "type": getattr(item, "type", "fact"),
                    "context": getattr(item, "context", None),
                    "occurred_start": str(getattr(item, "occurred_start", "") or ""),
                    "mentioned_at": str(getattr(item, "mentioned_at", "") or ""),
                    "tags": list(getattr(item, "tags", None) or []),
                }
            )
        return memories

    async def reflect_on_incident(
        self, *, query: str, service: str | None = None
    ) -> dict[str, Any]:
        tags = [f"service:{service}"] if service else None
        resp = await self.client.areflect(
            bank_id=self.bank_id,
            query=query,
            budget="low",
            context=f"Active production triage for {service or 'platform'}",
            tags=tags,
            tags_match="any",
            include_facts=True,
        )
        based_on = getattr(resp, "based_on", None)
        mem_refs = len(getattr(based_on, "memories", None) or []) if based_on else 0
        mm_refs = len(getattr(based_on, "mental_models", None) or []) if based_on else 0
        return {
            "text": getattr(resp, "text", "") or "",
            "based_on": mem_refs + mm_refs,
        }

    async def list_recent_memories(self, limit: int = 30) -> list[dict[str, Any]]:
        resp = await self.client.alist_memories(bank_id=self.bank_id, limit=limit)
        items = getattr(resp, "items", None) or []
        out: list[dict[str, Any]] = []
        for m in items:
            out.append(
                {
                    "id": str(getattr(m, "id", "")),
                    "text": getattr(m, "text", ""),
                    "type": getattr(m, "type", "world"),
                    "context": getattr(m, "context", ""),
                    "date": str(getattr(m, "date", "") or ""),
                    "tags": list(getattr(m, "tags", None) or []),
                    "document_id": getattr(m, "document_id", None),
                }
            )
        return out
