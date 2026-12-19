from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any
from groq import AsyncGroq

from .config import settings
from .memory import IncidentMemory

SYSTEM_PROMPT = (
    "You are an experienced SRE incident responder. Analyze the incoming alert "
    "and return ONLY valid JSON with these exact keys:\n"
    "{\n"
    '  "likely_root_cause": "concise diagnosis",\n'
    '  "immediate_actions": ["step 1", "step 2", "step 3"],\n'
    '  "avoid_actions": ["what not to do based on past failures or risks"],\n'
    '  "team_preferences": ["relevant engineer rules or timing constraints"],\n'
    '  "confidence": "high | medium | low",\n'
    '  "estimated_ttm_minutes": 15\n'
    "}\n"
    "Be specific, operational, and concise. Do not wrap output in markdown if possible."
)


def _extract_json(raw: str) -> dict[str, Any]:
    text = (raw or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                pass
    return {
        "likely_root_cause": text or "Unable to parse structured diagnosis.",
        "immediate_actions": ["Inspect service logs and recent deployments."],
        "avoid_actions": [],
        "team_preferences": [],
        "confidence": "low",
        "estimated_ttm_minutes": 30,
    }


class IncidentAgent:
    """Runs side-by-side stateless vs Hindsight-backed incident triage."""

    def __init__(self, memory: IncidentMemory) -> None:
        if not settings.groq_api_key:
            raise RuntimeError("GROQ_API_KEY is not configured in .env")
        self.groq = AsyncGroq(api_key=settings.groq_api_key)
        self.memory = memory

    async def close(self) -> None:
        await self.groq.close()

    async def _complete_json(self, user_prompt: str) -> tuple[dict[str, Any], str]:
        models = [settings.groq_model] + [
            m for m in settings.groq_fallback_models if m != settings.groq_model
        ]
        last_err: Exception | None = None
        for model in models:
            try:
                resp = await self.groq.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                    temperature=0.2,
                    max_tokens=1100,
                )
                content = resp.choices[0].message.content or ""
                if not content.strip():
                    raise ValueError(f"Empty response content from {model}")
                return _extract_json(content), model
            except Exception as exc:
                last_err = exc
                continue
        raise RuntimeError(f"All Groq models failed: {last_err}")

    async def analyze(
        self,
        *,
        service: str,
        severity: str,
        alert_text: str,
        include_baseline: bool = True,
    ) -> dict[str, Any]:
        started = time.perf_counter()

        recalled, reflection = await asyncio.gather(
            self.memory.recall_context(
                query=f"{service} {severity} {alert_text}",
                service=service,
            ),
            self.memory.reflect_on_incident(
                query=(
                    f"Given past incidents on `{service}`, what is the most likely root cause, "
                    f"what failed fixes must we avoid, and what team rules apply to: {alert_text}"
                ),
                service=service,
            ),
        )

        memory_lines = [f"- [{m['type']}] {m['text']}" for m in recalled[:6]]
        memory_block = (
            "\n".join(memory_lines)
            if memory_lines
            else "No prior matching incidents found in memory."
        )
        reflect_text = reflection.get("text") or "No prior reflection synthesis available."

        hindsight_prompt = (
            f"Incoming Alert:\nService: {service}\nSeverity: {severity}\n"
            f"Details: {alert_text}\n\n"
            f"Hindsight Recalled Memories ({len(recalled)} matches):\n{memory_block}\n\n"
            f"Hindsight Reflection Synthesis:\n{reflect_text}\n\n"
            "Use the recalled history, failed attempts to avoid, and team preferences "
            "to give a concrete, history-aware triage plan. If no prior history matches, say so honestly."
        )

        if include_baseline:
            baseline_prompt = (
                f"Incoming Alert:\nService: {service}\nSeverity: {severity}\n"
                f"Details: {alert_text}\n\n"
                "Note: You have NO access to past incident history or team runbooks."
            )
            (baseline_data, baseline_model), (memory_data, memory_model) = await asyncio.gather(
                self._complete_json(baseline_prompt),
                self._complete_json(hindsight_prompt),
            )
        else:
            baseline_data, baseline_model = None, ""
            memory_data, memory_model = await self._complete_json(hindsight_prompt)

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return {
            "service": service,
            "severity": severity,
            "alert_text": alert_text,
            "elapsed_ms": elapsed_ms,
            "models": {"baseline": baseline_model, "hindsight": memory_model},
            "baseline": baseline_data,
            "hindsight": memory_data,
            "recalled_memories": recalled,
            "reflection": reflection,
        }
