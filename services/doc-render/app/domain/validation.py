"""Валидация датасета объекта: JSON Schema + доменные проверки.

Доменные проверки покрывают то, что схема выразить не может: ссылочную
целостность фотоматериалов, соответствие enum-значений справочникам
(схема и справочники — разные файлы, возможен дрейф) и правило
«итоговая категория объекта не лучше худшей категории несущих конструкций».
"""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterator

from jsonschema import Draft202012Validator

from .dictionaries import (
    CATEGORY_TS,
    DEFECT_CAUSES,
    NORM_REGISTRY,
    SYSTEM_PROFILES,
    category_severity,
    worst_category,
)

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "data" / "object-dataset.schema.json"


@lru_cache
def _validator() -> Draft202012Validator:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    return Draft202012Validator(schema)


def validate_dataset(data: Any) -> list[str]:
    """Список ошибок датасета; пустой список — датасет пригоден для рендера."""
    errors = _schema_errors(data)

    if errors:
        # Доменные проверки предполагают корректную структуру датасета.
        return errors

    return [*_photo_errors(data), *_enum_errors(data), *_category_errors(data)]


def _schema_errors(data: Any) -> list[str]:
    errors = sorted(_validator().iter_errors(data), key=lambda error: list(error.absolute_path))

    return [f"{_path(error.absolute_path) or '<корень>'}: {error.message}" for error in errors]


def _path(parts: Any) -> str:
    out = ""

    for part in parts:
        if isinstance(part, int):
            out += f"[{part}]"
        else:
            out += f".{part}" if out else str(part)

    return out


def _photo_errors(data: Any) -> list[str]:
    errors: list[str] = []
    known: set[int] = set()

    for index, photo in enumerate(data["photos"]):
        if photo["id"] in known:
            errors.append(f"photos[{index}].id: дублирующийся номер фото {photo['id']}")

        known.add(photo["id"])

    for path, photo_ids in _photo_refs(data):
        for photo_id in photo_ids:
            if photo_id not in known:
                errors.append(f"{path}: ссылка на несуществующее фото № {photo_id}")

    return errors


def _photo_refs(data: Any) -> Iterator[tuple[str, list[int]]]:
    for index, construction in enumerate(data["constructions"]):
        yield f"constructions[{index}].photo_ids", construction.get("photo_ids", [])
        ledger = construction.get("ledger", {})
        yield f"constructions[{index}].ledger.photo_ids", ledger.get("photo_ids", [])

    for index, system in enumerate(data.get("systems", [])):
        yield f"systems[{index}].photo_ids", system.get("photo_ids", [])


def _enum_errors(data: Any) -> list[str]:
    errors: list[str] = []

    for path, value, registry, title in _enum_refs(data):
        if value not in registry:
            errors.append(f"{path}: значение «{value}» отсутствует в справочнике {title}")

    return errors


def _enum_refs(data: Any) -> Iterator[tuple[str, str, Any, str]]:
    overall = data["overall"]
    yield "overall.category", overall["category"], CATEGORY_TS, "CATEGORY_TS"

    for index, cause in enumerate(overall.get("causes", [])):
        yield f"overall.causes[{index}]", cause, DEFECT_CAUSES, "DEFECT_CAUSES"

    for index, construction in enumerate(data["constructions"]):
        base = f"constructions[{index}]"
        yield f"{base}.category", construction["category"], CATEGORY_TS, "CATEGORY_TS"

        for defect_index, defect in enumerate(construction.get("defects", [])):
            if "cause" in defect:
                yield f"{base}.defects[{defect_index}].cause", defect["cause"], DEFECT_CAUSES, "DEFECT_CAUSES"

        ledger = construction.get("ledger", {})

        for cause_index, cause in enumerate(ledger.get("causes", [])):
            yield f"{base}.ledger.causes[{cause_index}]", cause, DEFECT_CAUSES, "DEFECT_CAUSES"

    for index, system in enumerate(data.get("systems", [])):
        base = f"systems[{index}]"
        yield f"{base}.type", system["type"], SYSTEM_PROFILES, "SYSTEM_PROFILES"
        yield f"{base}.category", system["category"], CATEGORY_TS, "CATEGORY_TS"

        for defect_index, defect in enumerate(system.get("defects", [])):
            if "cause" in defect:
                yield f"{base}.defects[{defect_index}].cause", defect["cause"], DEFECT_CAUSES, "DEFECT_CAUSES"

    for path, norm_key in _norm_refs(data):
        yield path, norm_key, NORM_REGISTRY, "NORM_REGISTRY"


def _norm_refs(data: Any) -> Iterator[tuple[str, str]]:
    if "sp_ref" in data["climate"]:
        yield "climate.sp_ref", data["climate"]["sp_ref"]

    for index, norm_key in enumerate(data.get("strength", {}).get("norm_refs", [])):
        yield f"strength.norm_refs[{index}]", norm_key

    for index, variant in enumerate(data.get("thermal", [])):
        for ref_index, norm_key in enumerate(variant.get("sp_refs", [])):
            yield f"thermal[{index}].sp_refs[{ref_index}]", norm_key

    for index, calc in enumerate(data.get("structural", [])):
        for ref_index, norm_key in enumerate(calc.get("norm_refs", [])):
            yield f"structural[{index}].norm_refs[{ref_index}]", norm_key

    wear = data.get("wear", {})

    if "norm_ref" in wear:
        yield "wear.norm_ref", wear["norm_ref"]


def _category_errors(data: Any) -> list[str]:
    categories = [
        construction["category"]
        for construction in data["constructions"]
        if construction.get("load_bearing")
    ]
    worst = worst_category(categories)
    overall = data["overall"]["category"]

    if worst is None or overall not in CATEGORY_TS:
        return []

    if category_severity(overall) < category_severity(worst):
        return [
            "overall.category: итоговая категория «{0}» лучше худшей категории "
            "несущих конструкций «{1}»".format(
                CATEGORY_TS[overall]["nominative"],
                CATEGORY_TS[worst]["nominative"],
            )
        ]

    return []
