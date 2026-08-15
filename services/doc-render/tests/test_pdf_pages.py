"""Растеризация PDF-скана: страницы отдаются картинками для vision-ветки конвейера."""

import io
import zipfile

from conftest import build_scan_pdf, build_text_pdf
from PIL import Image

from app.pdf_pages import render_pages


def pages_of(archive: bytes) -> list[Image.Image]:
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        return [Image.open(io.BytesIO(bundle.read(name))) for name in sorted(bundle.namelist())]


def test_every_page_becomes_an_image():
    archive = render_pages(build_scan_pdf(3), 1600)

    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        # Имена нумерованные: порядок страниц восстанавливается сортировкой.
        assert bundle.namelist() == ["page-0001.jpg", "page-0002.jpg", "page-0003.jpg"]

    assert [image.format for image in pages_of(archive)] == ["JPEG"] * 3


def test_long_side_is_scaled_to_the_requested_size():
    [image] = pages_of(render_pages(build_text_pdf(["Zdanie pyatietazhnoe"]), 1600))

    # A4 (595x842 pt) при длинной стороне 1600 px — это 137 dpi.
    assert max(image.size) == 1600
    assert image.size == (1131, 1600)


def test_smaller_size_is_honoured():
    [image] = pages_of(render_pages(build_text_pdf(["Zdanie pyatietazhnoe"]), 800))

    assert max(image.size) == 800


def test_rasterize_endpoint_returns_the_pages_as_a_zip(client, storage):
    storage.put("raw/b/scan.pdf", build_scan_pdf(2), "application/pdf")

    response = client.post("/rasterize-pdf", json={"s3Key": "raw/b/scan.pdf", "fileName": "паспорт.pdf"})

    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/zip"

    with zipfile.ZipFile(io.BytesIO(response.content)) as bundle:
        assert bundle.namelist() == ["page-0001.jpg", "page-0002.jpg"]


def test_rasterize_endpoint_reports_a_missing_document(client):
    response = client.post("/rasterize-pdf", json={"s3Key": "raw/b/none.pdf"})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "document_missing"


def test_rasterize_endpoint_rejects_a_document_that_is_not_a_pdf(client, storage):
    storage.put("raw/b/doc.docx", b"PK\x03\x04", "application/octet-stream")

    response = client.post("/rasterize-pdf", json={"s3Key": "raw/b/doc.docx", "fileName": "описание.docx"})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "unsupported_format"


def test_rasterize_endpoint_reports_a_broken_pdf(client, storage):
    storage.put("raw/b/broken.pdf", b"not a pdf at all", "application/pdf")

    response = client.post("/rasterize-pdf", json={"s3Key": "raw/b/broken.pdf", "fileName": "broken.pdf"})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "extraction_failed"
