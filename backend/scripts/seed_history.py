import asyncio
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.memory import IncidentMemory

SEED_MARKER = Path(__file__).resolve().parents[2] / ".seed_state.json"
DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "incidents.json"


async def _seed_async(force: bool = False) -> dict:
    if SEED_MARKER.exists() and not force:
        existing = json.loads(SEED_MARKER.read_text(encoding="utf-8"))
        return {"skipped": True, "reason": "already_seeded", **existing}

    incidents = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    mem = IncidentMemory()
    try:
        await mem.ensure_bank()
        seeded_ids: list[str] = []
        for inc in incidents:
            await mem.retain_incident(
                incident_id=inc["incident_id"],
                service=inc["service"],
                severity=inc["severity"],
                summary=inc["summary"],
                root_cause=inc["root_cause"],
                failed_attempts=inc.get("failed_attempts", ""),
                resolution=inc["resolution"],
                engineer=inc["engineer"],
                preferences_or_rule=inc.get("preferences_or_rule", ""),
                timestamp=inc["timestamp"],
            )
            seeded_ids.append(inc["incident_id"])

        state = {"bank_id": mem.bank_id, "seeded_count": len(seeded_ids), "ids": seeded_ids}
        SEED_MARKER.write_text(json.dumps(state, indent=2), encoding="utf-8")
        return {"skipped": False, **state}
    finally:
        await mem.close()


def seed(force: bool = False) -> dict:
    return asyncio.run(_seed_async(force=force))


if __name__ == "__main__":
    result = seed(force="--force" in sys.argv)
    print(json.dumps(result, indent=2))
