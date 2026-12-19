import os
from pathlib import Path
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env")


class Settings:
    groq_api_key: str = os.getenv("GROQ_API_KEY", "").strip()
    groq_model: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
    groq_fallback_models: tuple[str, ...] = (
        "openai/gpt-oss-120b",
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-20b",
    )
    hindsight_api_key: str = os.getenv("HINDSIGHT_API_KEY", "").strip()
    hindsight_base_url: str = os.getenv(
        "HINDSIGHT_BASE_URL", "https://api.hindsight.vectorize.io"
    ).strip()
    hindsight_bank_id: str = os.getenv("HINDSIGHT_BANK_ID", "incidentops-prod").strip()


settings = Settings()
