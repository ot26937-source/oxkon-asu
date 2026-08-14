from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    s3_endpoint: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "oxkon"
    s3_region: str = "us-east-1"
    # Шаблон по умолчанию: бандл в MinIO появляется на этапе реестра шаблонов,
    # до этого рендер идёт по шаблону, вложенному в образ.
    template_path: str = str(ROOT / "templates" / "tzk" / "main.docx")
    artifact_prefix: str = "artifacts"


@lru_cache
def get_settings() -> Settings:
    return Settings()
