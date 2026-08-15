"""Рендер контекста в DOCX: docxtpl + подстановка картинок + пост-обработка."""

from io import BytesIO
from pathlib import Path
from typing import Any, Callable

from docx.oxml.ns import qn
from docx.oxml.parser import OxmlElement
from docx.shared import Mm, Pt, RGBColor
from docxtpl import DocxTemplate, InlineImage
from jinja2 import TemplateError
from PIL import Image

from .mapper import ImageSlot
from .packaging import freeze_zip_timestamps

# Целевое разрешение вставляемых изображений (спецификация: фото ~150 dpi).
DPI = 150
JPEG_QUALITY = 85

DRAFT_MARK = "ЧЕРНОВИК"

# Префиксы предупреждений о слотах, оставшихся без картинки: по ним HTTP-слой
# отличает «в документе дыра вместо фото» от прочих замечаний рендера.
EMPTY_IMAGE_PREFIXES = ("изображение не найдено", "изображение не обработано")

ImageLoader = Callable[[ImageSlot], bytes | None]


class RenderError(Exception):
    """Ошибка шаблона или контекста — наружу отдаётся как HTTP 422."""


def empty_image_warnings(warnings: list[str]) -> list[str]:
    """Предупреждения о фотослотах, которые остались пустыми."""
    return [warning for warning in warnings if warning.startswith(EMPTY_IMAGE_PREFIXES)]


def render_docx(
    template_path: Path,
    context: dict,
    load_image: ImageLoader,
    draft: bool = False,
) -> tuple[bytes, list[str]]:
    """Контекст → байты .docx; вторым значением — предупреждения рендера."""
    warnings: list[str] = []

    try:
        template = DocxTemplate(str(template_path))
        # DocxTemplate читает файл лениво — открываем сразу, чтобы битый бандл
        # шаблона не всплыл посреди рендера
        template.init_docx()
    except Exception as error:
        raise RenderError(f"шаблон не читается: {error}") from error

    resolved = _resolve_images(context, template, load_image, warnings)

    try:
        template.render(resolved)
    except TemplateError as error:
        raise RenderError(_template_error_text(error)) from error

    # именно template.docx: get_docx() перезагружает шаблон с диска и теряет рендер
    document = template.docx
    _ensure_update_fields(document)

    if draft:
        _add_draft_mark(document)

    buffer = BytesIO()
    template.save(buffer)

    # Без фиксации меток времени два рендера одного датасета дают разный sha256
    # при побайтово одинаковом содержимом записей архива.
    return freeze_zip_timestamps(buffer.getvalue()), warnings


def _template_error_text(error: TemplateError) -> str:
    parts = [type(error).__name__, str(error)]
    lineno = getattr(error, "lineno", None)

    if lineno:
        parts.append(f"строка шаблона {lineno}")

    return ": ".join(part for part in parts if part)


def _resolve_images(
    value: Any,
    template: DocxTemplate,
    load_image: ImageLoader,
    warnings: list[str],
) -> Any:
    if isinstance(value, ImageSlot):
        data = load_image(value)

        if not data:
            warnings.append(f"изображение не найдено: {_slot_name(value)} — вставлено пустое место")
            return ""

        try:
            stream, width_mm = _prepare_image(data, value.width_mm, value.max_height_mm)
        except Exception as error:
            warnings.append(f"изображение не обработано: {_slot_name(value)} ({error})")
            return ""

        return InlineImage(template, stream, width=Mm(width_mm))

    if isinstance(value, dict):
        return {key: _resolve_images(item, template, load_image, warnings) for key, item in value.items()}

    if isinstance(value, list):
        return [_resolve_images(item, template, load_image, warnings) for item in value]

    return value


def _slot_name(slot: ImageSlot) -> str:
    return f"фото № {slot.photo_id}" if slot.photo_id is not None else f"ассет {slot.asset_id}"


def _prepare_image(
    data: bytes, width_mm: float, max_height_mm: float | None = None
) -> tuple[BytesIO, float]:
    """Пережать под целевую ширину при DPI: образец без сжатия — 45 МБ media.

    Вторым значением — фактическая ширина вставки: у листа-скана картинка обязана
    поместиться в высоту страницы, поэтому портретный скан ужимается по max_height_mm.
    """
    image = Image.open(BytesIO(data))
    image.load()

    if image.mode != "RGB":
        image = image.convert("RGB")

    if max_height_mm is not None:
        width_mm = min(width_mm, max_height_mm * image.width / image.height)

    target = max(1, round(width_mm / 25.4 * DPI))

    if image.width > target:
        height = max(1, round(image.height * target / image.width))
        image = image.resize((target, height), Image.LANCZOS)

    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=JPEG_QUALITY, dpi=(DPI, DPI))
    buffer.seek(0)

    return buffer, width_mm


def _ensure_update_fields(document) -> None:
    """updateFields=true — Word пересчитает TOC, PAGE и NUMPAGES при открытии."""
    settings = document.settings.element
    element = settings.find(qn("w:updateFields"))

    if element is None:
        element = OxmlElement("w:updateFields")
        settings.append(element)

    element.set(qn("w:val"), "true")


def _add_draft_mark(document) -> None:
    """Пометка «ЧЕРНОВИК» первой строкой титульного листа (mode=draft)."""
    paragraph = document.add_paragraph()
    run = paragraph.add_run(DRAFT_MARK)
    run.bold = True
    run.font.size = Pt(28)
    run.font.color.rgb = RGBColor(0xC0, 0x00, 0x00)
    paragraph.alignment = 1  # WD_ALIGN_PARAGRAPH.CENTER
    document.element.body.insert(0, paragraph._p)
