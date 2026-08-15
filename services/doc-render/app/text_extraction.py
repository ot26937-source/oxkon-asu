"""Извлечение текста из документов объекта: docx, pdf, txt.

Живёт здесь, а не в Node: python-docx уже в образе (им же рендерится ТЗК), pypdf —
одна строка в requirements, а документ читается прямо из S3, минуя память API.
"""

from io import BytesIO
from pathlib import PurePosixPath

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph
from pypdf import PdfReader

DOCX_EXTENSIONS = {".docx"}
PDF_EXTENSIONS = {".pdf"}
TEXT_EXTENSIONS = {".txt", ".csv", ".md"}

TEXT_ENCODINGS = ("utf-8", "cp1251")


class UnsupportedFormat(Exception):
    """Формат документа не разбирается: нужен другой конвейер (скан → OCR, .doc → конвертация)."""


class ExtractionError(Exception):
    """Файл заявленного формата, но не читается: битый архив, повреждённый PDF."""


def detect_format(name: str) -> str:
    suffix = PurePosixPath(name).suffix.lower()

    if suffix in DOCX_EXTENSIONS:
        return "docx"

    if suffix in PDF_EXTENSIONS:
        return "pdf"

    if suffix in TEXT_EXTENSIONS:
        return "txt"

    raise UnsupportedFormat(f"{name}: формат не поддерживается (ожидались .docx, .pdf, .txt)")


class _Accumulator:
    """Копит абзацы до предела max_chars: длинный документ не читается целиком без нужды."""

    def __init__(self, max_chars: int) -> None:
        self.max_chars = max_chars
        self.blocks: list[str] = []
        self.chars = 0
        self.truncated = False

    @property
    def full(self) -> bool:
        return self.chars >= self.max_chars

    def add(self, text: str) -> None:
        text = " ".join(text.split())

        if not text or self.full:
            self.truncated = self.truncated or self.full

            return

        self.blocks.append(text)
        self.chars += len(text) + 1

    def text(self) -> str:
        joined = "\n".join(self.blocks)

        if len(joined) > self.max_chars:
            self.truncated = True

            return joined[: self.max_chars]

        return joined


def _iter_blocks(document: Document):
    """Абзацы и таблицы в порядке документа: заголовок и его таблица не разъезжаются."""
    for child in document.element.body.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, document)
        elif child.tag == qn("w:tbl"):
            yield Table(child, document)


def _row_text(row) -> str:
    """Ячейки строки через « | »; повтор — это объединённая ячейка, а не новые данные."""
    cells: list[str] = []

    for cell in row.cells:
        text = " ".join(cell.text.split())

        if text and (not cells or cells[-1] != text):
            cells.append(text)

    return " | ".join(cells)


def _extract_docx(data: bytes, accumulator: _Accumulator) -> None:
    try:
        document = Document(BytesIO(data))
    except Exception as error:  # noqa: BLE001 — python-docx бросает разное на битых файлах
        raise ExtractionError(f"docx не читается: {type(error).__name__}: {error}") from error

    for block in _iter_blocks(document):
        if accumulator.full:
            return

        if isinstance(block, Paragraph):
            accumulator.add(block.text)
        else:
            for row in block.rows:
                accumulator.add(_row_text(row))


def _extract_pdf(data: bytes, accumulator: _Accumulator) -> tuple[int, float]:
    """Число страниц и плотность текстового слоя: символов на прочитанную страницу."""
    try:
        reader = PdfReader(BytesIO(data))
    except Exception as error:  # noqa: BLE001 — pypdf бросает разное на битых файлах
        raise ExtractionError(f"pdf не читается: {type(error).__name__}: {error}") from error

    pages = len(reader.pages)
    read = 0

    # Постранично: на длинном PDF выход обрывается по пределу, а не после полного разбора.
    for page in reader.pages:
        if accumulator.full:
            break

        read += 1

        for line in (page.extract_text() or "").splitlines():
            accumulator.add(line)

    # Плотность считается по прочитанным страницам, а не по всем: иначе обрыв по пределу
    # на длинном документе выглядел бы как отсутствие текстового слоя.
    return pages, accumulator.chars / read if read else 0.0


def _decode(data: bytes) -> str:
    for encoding in TEXT_ENCODINGS:
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue

    return data.decode("utf-8", errors="replace")


def extract_text(data: bytes, name: str, max_chars: int) -> tuple[str, bool, int | None, str, float | None]:
    """Текст, признак обрезки, число страниц, формат и плотность текстового слоя (для pdf)."""
    document_format = detect_format(name)
    accumulator = _Accumulator(max_chars)
    pages: int | None = None
    chars_per_page: float | None = None

    if document_format == "docx":
        _extract_docx(data, accumulator)
    elif document_format == "pdf":
        pages, chars_per_page = _extract_pdf(data, accumulator)
    else:
        for line in _decode(data).splitlines():
            accumulator.add(line)

    return accumulator.text(), accumulator.truncated, pages, document_format, chars_per_page
