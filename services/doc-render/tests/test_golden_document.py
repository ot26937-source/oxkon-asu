"""Golden-file: нормализованный word/document.xml против снапшота в репозитории.

Снапшот tests/golden/document.normalized.xml фиксирует совместный результат
шаблона и маппера: любая правка templates/tzk/main.docx или app/mapper.py,
меняющая тело документа, делает этот тест красным.

Обновлять снапшот только осознанно, посмотрев глазами git diff:

    UPDATE_GOLDEN=1 pytest tests/test_golden_document.py

Нормализация (conftest.normalized_document_xml) убирает недетерминированное —
rsid, номера связей r:id/r:embed, id графических объектов, — иначе снапшот
мигал бы от прогона к прогону.
"""

import difflib
import itertools
import os
from pathlib import Path

import pytest
from conftest import normalized_document_xml

SNAPSHOT_PATH = Path(__file__).parent / "golden" / "document.normalized.xml"
DIFF_LINES = 40


def test_normalized_document_matches_snapshot(golden_docx: bytes):
    actual = normalized_document_xml(golden_docx)

    if os.environ.get("UPDATE_GOLDEN") == "1":
        SNAPSHOT_PATH.parent.mkdir(parents=True, exist_ok=True)
        SNAPSHOT_PATH.write_text(actual, encoding="utf-8")
        pytest.skip(f"снапшот перезаписан: {SNAPSHOT_PATH}")

    assert SNAPSHOT_PATH.is_file(), f"нет снапшота {SNAPSHOT_PATH}: UPDATE_GOLDEN=1 pytest"

    expected = SNAPSHOT_PATH.read_text(encoding="utf-8")

    if actual != expected:
        diff = itertools.islice(
            difflib.unified_diff(
                expected.splitlines(),
                actual.splitlines(),
                fromfile="снапшот",
                tofile="рендер",
                lineterm="",
            ),
            DIFF_LINES,
        )
        pytest.fail(
            "document.xml разошёлся со снапшотом; если это ожидаемая правка "
            "шаблона или маппера — UPDATE_GOLDEN=1 pytest\n" + "\n".join(diff)
        )


def test_normalization_strips_volatile_ids(golden_docx: bytes):
    """Страховка: в снапшот не должны просачиваться меняющиеся идентификаторы."""
    normalized = normalized_document_xml(golden_docx)

    assert "w:rsidR=" not in normalized
    assert 'r:embed="rId"' in normalized
    assert 'r:embed="rId3' not in normalized
    assert '<wp:docPr id=""' in normalized
