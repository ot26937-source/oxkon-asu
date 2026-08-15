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


def build_text_pdf(lines: list[str]) -> bytes:
    """Минимальный PDF с текстовым слоем: по строке на страницу, A4, Helvetica.

    Строки — только latin-1: у стандартного Helvetica кириллицы нет, а подмешивать
    сюда встроенный шрифт ради теста плотности текстового слоя незачем.
    """
    pages = [3 + 2 * index for index in range(len(lines))]
    font = 3 + 2 * len(lines)
    kids = " ".join(f"{number} 0 R" for number in pages)
    objects = [
        (1, "<< /Type /Catalog /Pages 2 0 R >>"),
        (2, f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>"),
        (font, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
    ]

    for number, line in zip(pages, lines):
        content = f"BT /F1 12 Tf 40 800 Td ({line}) Tj ET"
        objects.append(
            (
                number,
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
                f"/Resources << /Font << /F1 {font} 0 R >> >> /Contents {number + 1} 0 R >>",
            )
        )
        objects.append((number + 1, f"<< /Length {len(content)} >>\nstream\n{content}\nendstream"))

    body = bytearray(b"%PDF-1.4\n")
    offsets: dict[int, int] = {}

    for number, source in sorted(objects):
        offsets[number] = len(body)
        body += f"{number} 0 obj\n{source}\nendobj\n".encode("latin-1")

    xref_at = len(body)
    size = max(offsets) + 1
    body += f"xref\n0 {size}\n0000000000 65535 f \n".encode()

    for number in range(1, size):
        body += f"{offsets[number]:010d} 00000 n \n".encode()

    body += f"trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{xref_at}\n%%EOF\n".encode()

    return bytes(body)


def build_scan_pdf(pages: int = 2) -> bytes:
    """PDF-скан: по одной картинке на страницу и ни одного символа текста."""
    from PIL import Image, ImageDraw

    images = []

    for index in range(pages):
        image = Image.new("RGB", (600, 850), "white")
        ImageDraw.Draw(image).line((40, 60 + 20 * index, 560, 300), fill="black", width=3)
        images.append(image)

    buffer = io.BytesIO()
    images[0].save(buffer, format="PDF", save_all=True, append_images=images[1:], resolution=150.0)

    return buffer.getvalue()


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
