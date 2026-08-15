"""Детерминированная упаковка zip (docx — это zip): байты зависят только от содержимого.

Только stdlib: модуль импортируется и рендером, и сборщиком шаблона.
"""

import zipfile
from io import BytesIO
from pathlib import Path

# zip хранит время записи, поэтому две упаковки одинакового содержимого дают
# разные байты и разный sha256. Метка фиксируется — и повторная сборка шаблона
# или повторный рендер того же датасета воспроизводимы побайтово.
ZIP_TIMESTAMP = (1980, 1, 1, 0, 0, 0)


def freeze_zip_timestamps(data: bytes) -> bytes:
    """Перепаковать архив, заменив время записей на фиксированное."""
    with zipfile.ZipFile(BytesIO(data)) as source:
        items = [(info, source.read(info.filename)) for info in source.infolist()]

    buffer = BytesIO()

    with zipfile.ZipFile(buffer, "w") as target:
        for info, payload in items:
            frozen = zipfile.ZipInfo(info.filename, ZIP_TIMESTAMP)
            frozen.compress_type = info.compress_type
            frozen.external_attr = info.external_attr
            target.writestr(frozen, payload)

    return buffer.getvalue()


def freeze_zip_file(path: Path) -> None:
    """То же для архива на диске."""
    path.write_bytes(freeze_zip_timestamps(path.read_bytes()))
