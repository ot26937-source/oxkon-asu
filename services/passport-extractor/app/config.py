import os
from typing import Optional
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    llm_base_url: str = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1")
    llm_model: str = os.getenv("LLM_MODEL", "qwen2.5-vl:7b")
    llm_api_key: Optional[str] = os.getenv("LLM_API_KEY")
    llm_timeout_ms: int = int(os.getenv("LLM_TIMEOUT_MS", "60000"))
    prompt_name: str = os.getenv("PROMPT_NAME", "passport-extractor")
    prompt_version: str = os.getenv("PROMPT_VERSION", "1.1.0")
    prompt_path: str = os.getenv("PROMPT_PATH", "/app/prompts/passport-extractor/1.1.0.md")

    class Config:
        env_file = ".env"

def get_settings():
    return Settings()
