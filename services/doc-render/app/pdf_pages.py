"""Растеризация PDF без текстового слоя: страницы становятся изображениями для vision-конвейера.

pypdfium2 ставится колесом и не тянет системных зависимостей — образ остаётся python:3.12-slim
без пакетов дистрибутива (pdftoppm потребовал бы poppler-utils).

Живёт здесь, а не в Node, по той же причине, что и извлечение текста: документ читается
прямо из S3, и сканированный паспорт на десятки мегабайт не проходит через память API.
"""

import zipfile
from io import BytesIO

import pypdfium2 as pdfium

from .text_extraction import ExtractionError

JPEG_QUALITY = 85


def render_pages(data: bytes, max_side: int) -> bytes:
    """ZIP со страницами page-0001.jpg…: один ответ на документ, API пишет его на диск потоком.

    Длинная сторона страницы приводится к max_side: рабочая копия ассета всё равно
    ужимается до этого размера, и рендер крупнее ушёл бы в мусор при первом же resize.
    """
    try:
        document = pdfium.PdfDocument(data)
        pages = len(document)
    except Exception as error:  # noqa: BLE001 — pdfium бросает разное на битых файлах
        raise ExtractionError(f"pdf не растеризуется: {type(error).__name__}: {error}") from error

    archive = BytesIO()

    # ZIP_STORED: jpeg уже сжат, deflate съел бы процессорное время впустую.
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_STORED) as bundle:
        for index in range(pages):
            page = document[index]
            width, height = page.get_size()
            image = page.render(scale=max_side / max(width, height)).to_pil()
            frame = BytesIO()

            image.convert("RGB").save(frame, format="JPEG", quality=JPEG_QUALITY)
            bundle.writestr(f"page-{index + 1:04d}.jpg", frame.getvalue())

    return archive.getvalue()
