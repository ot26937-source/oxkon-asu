import copy
import io
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.storage import StorageError, get_storage  # noqa: E402

GOLDEN_PATH = ROOT / "data" / "golden" / "tzk-sample.json"
TEMPLATE_PATH = ROOT / "templates" / "tzk" / "main.docx"


@pytest.fixture(scope="session")
def golden() -> dict:
    return json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


@pytest.fixture
def dataset(golden: dict) -> dict:
    return copy.deepcopy(golden)


class FakeStorage:
    """S3 в памяти: тесты не зависят от поднятого MinIO."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def get(self, key: str) -> bytes:
        if key not in self.objects:
            raise StorageError(f"{key}: нет объекта")

        return self.objects[key]

    def get_json(self, key: str) -> Any:
        return json.loads(self.get(key).decode("utf-8"))

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = data

    def put_json(self, key: str, data: Any) -> None:
        self.put(key, json.dumps(data, ensure_ascii=False).encode("utf-8"), "application/json")

    def exists(self, key: str) -> bool:
        return key in self.objects


@pytest.fixture
def storage() -> FakeStorage:
    return FakeStorage()


@pytest.fixture
def client(storage: FakeStorage) -> TestClient:
    app.dependency_overrides[get_storage] = lambda: storage
    yield TestClient(app)
    app.dependency_overrides.clear()


def local_image_loader(dataset: dict, base: Path):
    """Картинки golden-набора с диска: фотоматериалы и сканы приложений по path."""
    by_id = {photo["id"]: base / photo["path"] for photo in dataset["photos"]}
    by_asset = {photo["asset_id"]: base / photo["path"] for photo in dataset["photos"]}
    by_asset.update(
        (image["asset_id"], base / image["path"])
        for appendix in dataset.get("scans", [])
        for image in appendix["images"]
    )

    def load(slot):
        path = by_id.get(slot.photo_id) if slot.photo_id is not None else by_asset.get(slot.asset_id)

        return path.read_bytes() if path is not None else None

    return load


@pytest.fixture(scope="session")
def golden_docx(golden: dict) -> bytes:
    """Golden-датасет, отрендеренный с фотографиями из data/golden/images."""
    from app.mapper import build_context
    from app.rendering import render_docx

    context, _ = build_context(copy.deepcopy(golden))
    data, warnings = render_docx(TEMPLATE_PATH, context, local_image_loader(golden, GOLDEN_PATH.parent))

    assert warnings == [], warnings

    return data


# Недетерминированные атрибуты: счётчики rsid Word'а, номера связей (r:id/r:embed
# зависят от порядка вставки картинок) и сквозные id графических объектов.
_VOLATILE = (
    (re.compile(r'\s+w:rsid[A-Za-z]*="[^"]*"'), ""),
    (re.compile(r'(r:(?:id|embed))="rId\d+"'), r'\1="rId"'),
    (re.compile(r'(<(?:wp:docPr|pic:cNvPr)\s[^>]*?)id="\d+"'), r'\1id=""'),
)


def normalized_document_xml(data: bytes) -> str:
    """word/document.xml без недетерминированных id, по одному тегу в строке.

    Даты и прочая изменчивость docProps сюда не попадают: снимается только тело
    документа. Разбиение по тегам нужно, чтобы diff при падении был читаемым.
    """
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        xml = archive.read("word/document.xml").decode("utf-8")

    for pattern, replacement in _VOLATILE:
        xml = pattern.sub(replacement, xml)

    return xml.replace("><", ">\n<")


def paragraph_texts(docx_path: Path) -> list[str]:
    """Нормализованный document.xml: текст по абзацам, включая ячейки таблиц."""
    with zipfile.ZipFile(docx_path) as archive:
        xml = archive.read("word/document.xml").decode("utf-8")

    texts = []

    for match in re.finditer(r"<w:p[ >].*?</w:p>", xml, re.S):
        texts.append("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", match.group(0), re.S)))

    return texts


def footer_texts(docx_path: Path) -> dict[str, str]:
    with zipfile.ZipFile(docx_path) as archive:
        return {
            name: archive.read(name).decode("utf-8")
            for name in archive.namelist()
            if name.startswith("word/footer")
        }
