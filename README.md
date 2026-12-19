# IncidentOps

Production incident triage console backed by persistent memory using **Hindsight** (`retain`, `recall`, `reflect`) and **Groq** inference.

Instead of treating every outage like a blank slate, IncidentOps remembers historical root causes, fixes that failed in the past, verified runbook commands, and on-call team preferences across weeks of incidents.

## How Hindsight Memory Is Used

1. **Retain (`backend/app/memory.py`)**
   - Stores resolved incidents and post-mortems into a dedicated memory bank (`incidentops-prod`) tagged by `service:<name>` and `severity:<level>` with timestamps and `document_id` deduplication.
   - Captures both what fixed the outage and what *did not work*, plus engineer-specific operational rules.
2. **Recall (`recall_context`)**
   - Retrieves matching historical facts and consolidated observations scoped to the affected service before generating a triage plan.
3. **Reflect (`reflect_on_incident`)**
   - Synthesizes cross-incident patterns (for example, recurring bottlenecks or peak-hour rollback rules) to ground the final recommendation and prevent repeat mistakes.
4. **Live Learning Loop (`/api/resolve`)**
   - Resolving an incident in the UI immediately retains the new root cause and team rule into Hindsight so subsequent alerts on that service recall it right away.

## Architecture

- `backend/app/config.py` — Environment and model configuration (`.env`)
- `backend/app/memory.py` — Async Hindsight client wrapper (`ensure_bank`, `retain_incident`, `recall_context`, `reflect_on_incident`, `list_recent_memories`)
- `backend/app/agent.py` — Side-by-side stateless baseline vs. Hindsight-grounded Groq triage engine with structured JSON recovery and model fallback
- `backend/app/main.py` — FastAPI server (`/api/health`, `/api/presets`, `/api/analyze`, `/api/resolve`, `/api/memories`) + static serving for `frontend/dist`
- `backend/data/incidents.json` & `backend/scripts/seed_history.py` — Idempotent multi-week production incident history seeder
- `frontend/` — React + Vite triage console and live Memory Bank browser

## Setup & Run

1. Copy `.env.example` to `.env` and fill in your `GROQ_API_KEY` and `HINDSIGHT_API_KEY`.
2. Create the Python virtual environment and install backend dependencies:
   ```powershell
   uv venv .venv
   uv pip install --python .venv\Scripts\python.exe -r backend\requirements.txt
   ```
3. Seed the initial multi-week incident timeline (idempotent):
   ```powershell
   .venv\Scripts\python.exe backend\scripts\seed_history.py
   ```
4. Build the frontend:
   ```powershell
   cd frontend
   npm install
   npm run build
   cd ..
   ```
5. Start the application:
   ```powershell
   .\run.ps1
   ```
   Open `http://127.0.0.1:8000` in your browser.

6. Demo Link:
   https://drive.google.com/file/d/1kd1juExipCxlUFrVIa1roZQV2PIvX5TF/view?usp=sharing
