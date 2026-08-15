"""Извлечение текста из документов объекта: порядок блоков, таблицы, предел, форматы."""

import io

import docx
import pytest
from conftest import build_scan_pdf, build_text_pdf

from app.text_extraction import UnsupportedFormat, detect_format, extract_text


def build_docx() -> bytes:
    document = docx.Document()
    document.add_paragraph("Описание обследуемого здания")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Число этажей"
    table.cell(0, 1).text = "4"
    table.cell(1, 0).text = "Год ввода в эксплуатацию"
    table.cell(1, 1).text = "1980"
    document.add_paragraph("Фундаменты ленточные бетонные.")

    buffer = io.BytesIO()
    document.save(buffer)

    return buffer.getvalue()


def test_detect_format_by_extension():
    assert detect_format("Раздел ПД ТЗК.docx") == "docx"
    assert detect_format("scan.PDF") == "pdf"
    assert detect_format("notes.txt") == "txt"


def test_detect_format_rejects_unsupported():
    with pytest.raises(UnsupportedFormat):
        detect_format("Пояснительная записка.doc")


def test_docx_keeps_document_order_with_tables():
    text, truncated, pages, document_format, _ = extract_text(build_docx(), "описание.docx", 100_000)
    lines = text.splitlines()

    assert document_format == "docx"
    assert truncated is False
    assert pages is None
    # Таблица стоит между абзацами — так же она должна лечь и в текст.
    assert lines == [
        "Описание обследуемого здания",
        "Число этажей | 4",
        "Год ввода в эксплуатацию | 1980",
        "Фундаменты ленточные бетонные.",
    ]


def test_merged_cells_are_not_repeated():
    document = docx.Document()
    table = document.add_table(rows=1, cols=3)
    table.cell(0, 0).text = "Материал стен"
    # Объединённая ячейка возвращается из row.cells дважды — в тексте она нужна один раз.
    table.cell(0, 1).merge(table.cell(0, 2)).text = "кирпич"

    buffer = io.BytesIO()
    document.save(buffer)

    text, _, _, _, _ = extract_text(buffer.getvalue(), "t.docx", 100_000)

    assert text == "Материал стен | кирпич"


def test_long_document_is_truncated_at_the_limit():
    document = docx.Document()

    for index in range(500):
        document.add_paragraph(f"Абзац номер {index} с описанием конструкций здания.")

    buffer = io.BytesIO()
    document.save(buffer)

    text, truncated, _, _, _ = extract_text(buffer.getvalue(), "big.docx", 500)

    assert truncated is True
    assert len(text) <= 500


def test_plain_text_in_cp1251_is_decoded():
    text, truncated, pages, document_format, _ = extract_text(
        "Отмостка разрушена.".encode("cp1251"), "notes.txt", 1000
    )

    assert document_format == "txt"
    assert text == "Отмостка разрушена."
    assert (truncated, pages) == (False, None)


def test_pdf_reports_the_density_of_its_text_layer():
    line = "Zdanie pyatietazhnoe, god postroyki 1967."
    text, _, pages, document_format, chars_per_page = extract_text(
        build_text_pdf([line, line]), "описание.pdf", 100_000
    )

    assert (document_format, pages) == ("pdf", 2)
    assert text.splitlines() == [line, line]
    # Плотность считается по нормализованным строкам, как и сам текст.
    assert chars_per_page == pytest.approx(len(line) + 1)


def test_scanned_pdf_has_no_text_layer():
    text, _, pages, _, chars_per_page = extract_text(build_scan_pdf(3), "паспорт.pdf", 100_000)

    assert (text, pages, chars_per_page) == ("", 3, 0.0)


def test_density_is_measured_over_the_pages_that_were_read():
    line = "Zdanie pyatietazhnoe, god postroyki 1967."
    # Предел обрывает разбор на первой странице: плотность должна остаться плотностью
    # прочитанного, иначе обрезанный длинный документ выглядел бы сканом.
    _, truncated, pages, _, chars_per_page = extract_text(build_text_pdf([line] * 10), "длинный.pdf", 20)

    assert (truncated, pages) == (True, 10)
    assert chars_per_page == pytest.approx(len(line) + 1)


def test_extract_text_endpoint_reads_the_document_from_storage(client, storage):
    storage.put("raw/b/doc.docx", build_docx(), "application/octet-stream")

    response = client.post(
        "/extract-text", json={"s3Key": "raw/b/doc.docx", "fileName": "описание.docx"}
    )

    assert response.status_code == 200, response.text
    payload = response.json()

    assert payload["format"] == "docx"
    assert payload["truncated"] is False
    assert payload["chars"] == len(payload["text"])
    assert "Число этажей | 4" in payload["text"]
    # Плотность страницы есть только у pdf: у docx страниц нет.
    assert payload["charsPerPage"] is None


def test_extract_text_endpoint_reports_the_density_of_a_scan(client, storage):
    storage.put("raw/b/scan.pdf", build_scan_pdf(2), "application/pdf")

    response = client.post("/extract-text", json={"s3Key": "raw/b/scan.pdf", "fileName": "паспорт.pdf"})

    assert response.status_code == 200, response.text
    assert response.json()["charsPerPage"] == 0.0


def test_extract_text_endpoint_reports_a_missing_document(client):
    response = client.post("/extract-text", json={"s3Key": "raw/b/none.docx"})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "document_missing"


def test_extract_text_endpoint_reports_an_unsupported_format(client, storage):
    storage.put("raw/b/old.doc", b"\xd0\xcf\x11\xe0", "application/msword")

    response = client.post("/extract-text", json={"s3Key": "raw/b/old.doc", "fileName": "old.doc"})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "unsupported_format"


def test_extract_text_endpoint_reports_a_broken_file(client, storage):
    storage.put("raw/b/broken.docx", b"not a zip at all", "application/octet-stream")

    response = client.post(
        "/extract-text", json={"s3Key": "raw/b/broken.docx", "fileName": "broken.docx"}
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "extraction_failed"
