"""Рендер golden-датасета: документ открывается, инварианты оформления держатся."""

import copy
import io
import json
import re
import zipfile

import docx
import pytest
from conftest import (
    GOLDEN_PATH,
    TEMPLATE_PATH,
    footer_texts,
    local_image_loader,
    paragraph_texts,
)

from app.domain.dictionaries import CATEGORY_TS
from app.mapper import build_context
from app.packaging import ZIP_TIMESTAMP
from app.rendering import RenderError, render_docx
from app.storage import sha256_hex


@pytest.fixture(scope="module")
def rendered(tmp_path_factory) -> tuple:
    dataset = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
    context, _ = build_context(copy.deepcopy(dataset))
    data, warnings = render_docx(
        TEMPLATE_PATH, context, local_image_loader(dataset, GOLDEN_PATH.parent)
    )
    path = tmp_path_factory.mktemp("render") / "tzk.docx"
    path.write_bytes(data)

    return path, dataset, warnings


def test_document_opens_in_python_docx(rendered):
    path, _, warnings = rendered
    document = docx.Document(str(path))

    assert warnings == []
    assert len(document.sections) == 6
    assert len(document.paragraphs) > 100
    assert len(document.tables) >= 10


def test_no_jinja_tags_left(rendered):
    path, _, _ = rendered

    assert [text for text in paragraph_texts(path) if "{{" in text or "{%" in text] == []


def test_category_of_construction_rendered_everywhere_from_one_value(rendered):
    path, dataset, _ = rendered
    texts = paragraph_texts(path)
    body = "\n".join(texts)

    for construction in dataset["constructions"]:
        category = CATEGORY_TS[construction["category"]]
        title = construction["title"]

        # строка 35 паспорта
        assert f"{title} — {category['nominative']}" in body
        # вердикт-формула: раздел 5.x и повтор в разделе 7
        verdicts = [
            text
            for text in texts
            if text.startswith(f"{title}, в соответствии с положениями")
            and f"находятся в {category['prepositional']} техническом состоянии" in text
        ]
        assert len(verdicts) == 2, title

    # лист ведомости Г — та же категория из того же значения датасета
    for construction in dataset["constructions"]:
        if construction.get("ledger"):
            assert CATEGORY_TS[construction["category"]]["nominative"] in body


def test_photo_sheets_match_photos(rendered):
    path, dataset, _ = rendered
    captions = [text for text in paragraph_texts(path) if re.match(r"^Фото № \d+\. ", text)]

    assert len(captions) == len(dataset["photos"])

    for photo in dataset["photos"]:
        assert f"Фото № {photo['id']}. {photo['caption']}" in captions


def test_cipher_present_in_stamps(rendered):
    path, dataset, _ = rendered
    footers = footer_texts(path)
    cipher = dataset["doc"]["cipher"]

    assert len(footers) == 11
    # штампы есть во всех секциях, кроме титульной
    assert sum(cipher in xml for xml in footers.values()) == 10


def test_ledger_rows_equal_ledger_records(rendered):
    path, dataset, _ = rendered
    document = docx.Document(str(path))
    expected = sum(1 for item in dataset["constructions"] if item.get("ledger"))
    ledger = [table for table in document.tables if len(table.columns) == 7 and len(table.rows) == expected + 1]

    assert ledger, "ведомость Г не найдена"


def _image_count(dataset: dict) -> int:
    ledger_photos = sum(
        len(item["ledger"].get("photo_ids", []))
        for item in dataset["constructions"]
        if item.get("ledger")
    )
    scans = sum(len(appendix["images"]) for appendix in dataset.get("scans", []))

    # +1 — фото объекта на титуле
    return len(dataset["photos"]) + ledger_photos + scans + 1


def test_images_embedded(rendered):
    path, dataset, _ = rendered

    with zipfile.ZipFile(path) as archive:
        media = [name for name in archive.namelist() if name.startswith("word/media/")]

    assert len(media) == _image_count(dataset)


def test_scan_appendices_rendered_with_covers_and_captions(rendered):
    path, dataset, _ = rendered
    texts = paragraph_texts(path)

    for appendix in dataset["scans"]:
        assert f"Приложение {appendix['letter']}" in texts
        assert appendix["title"] in texts

        for image in appendix["images"]:
            assert image["caption"] in texts


def test_repeated_render_gives_the_same_sha256(rendered, dataset):
    """Воспроизводимость: те же вход и шаблон → тот же sha256 артефакта."""
    path, _, _ = rendered
    context, _ = build_context(dataset)
    data, _ = render_docx(TEMPLATE_PATH, context, local_image_loader(dataset, GOLDEN_PATH.parent))

    assert sha256_hex(data) == sha256_hex(path.read_bytes())


def test_zip_timestamps_are_frozen(rendered):
    """Время записей архива не участвует в байтах: иначе sha256 плыл бы по часам."""
    path, _, _ = rendered

    with zipfile.ZipFile(path) as archive:
        assert {info.date_time for info in archive.infolist()} == {ZIP_TIMESTAMP}


def test_missing_image_becomes_warning(dataset):
    context, _ = build_context(dataset)
    data, warnings = render_docx(TEMPLATE_PATH, context, lambda slot: None)

    assert len(warnings) == _image_count(dataset)
    assert docx.Document(io.BytesIO(data))


def test_draft_mode_marks_title_page(dataset):
    context, _ = build_context(dataset)
    data, _ = render_docx(TEMPLATE_PATH, context, lambda slot: None, draft=True)
    document = docx.Document(io.BytesIO(data))

    assert document.paragraphs[0].text == "ЧЕРНОВИК"


def test_broken_template_raises_render_error(tmp_path, dataset):
    broken = tmp_path / "broken.docx"
    broken.write_bytes(b"not a docx")
    context, _ = build_context(dataset)

    with pytest.raises(RenderError):
        render_docx(broken, context, lambda slot: None)
