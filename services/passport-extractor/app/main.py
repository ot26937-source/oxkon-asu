from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse
import base64
import json
from pathlib import Path

from .config import get_settings
from .fields import get_field_specs
from .llm_client import LlmClient

app = FastAPI(title="passport-extractor", version="1.0.0")
settings = get_settings()

def load_prompt() -> str:
    path = Path(settings.prompt_path)
    if not path.is_file():
        raise RuntimeError(f"Prompt not found at {path}")
    return path.read_text(encoding="utf-8")

PROMPT_TEXT = load_prompt()

@app.get("/health")
def health():
    return {"status": "ok", "model": settings.llm_model}

@app.post("/extract")
async def extract(
    file: UploadFile = File(...),
    known_address: str | None = Form(None),
    file_name: str | None = Form(None),
    folder_path: str | None = Form(None),
):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    data = await file.read()
    mime = file.content_type
    b64 = base64.b64encode(data).decode("utf-8")
    file_name = file_name or file.filename or "unknown"
    folder_path = folder_path or ""

    fields = get_field_specs()
    context = {
        "file_name": file_name,
        "folder_path": folder_path,
        "known_address": known_address,
        "fields": fields
    }

    system = PROMPT_TEXT
    user = f"Извлеки данные страницы паспорта здания.\n\nСлужебные данные:\n{json.dumps(context, ensure_ascii=False, indent=2)}"

    client = LlmClient(settings.llm_base_url, settings.llm_model, settings.llm_api_key, settings.llm_timeout_ms)
    try:
        result = await client.complete_vision(system, user, [(mime, b64)])
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"LLM error: {str(e)}")

    return JSONResponse(content=result)
