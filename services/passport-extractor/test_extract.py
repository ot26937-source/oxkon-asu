"""Быстрый локальный тест без реального LLM."""
import json
from pathlib import Path
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

# Мокаем LlmClient.complete_vision
from app import main
original = main.LlmClient.complete_vision

async def fake_complete(self, system, user, images_b64):
    return {
        "object.address": {"value": "Тест Адрес", "confidence": 0.9, "page": 1, "quote": "Адрес: Тест"},
        "building.floors": {"value": 2, "confidence": 0.8, "page": 1, "quote": "Число этажей — 2"}
    }

main.LlmClient.complete_vision = fake_complete

img_path = Path("/Users/olegtarasov/Documents/Projects/oxkon/full-version/services/doc-render/data/golden/images/photo-01.jpg")
with img_path.open("rb") as f:
    files = {"file": ("photo-01.jpg", f, "image/jpeg")}
    data = {"known_address": "", "file_name": "photo-01.jpg", "folder_path": "test"}
    resp = client.post("/extract", files=files, data=data)

print("Status:", resp.status_code)
print(json.dumps(resp.json(), ensure_ascii=False, indent=2))
