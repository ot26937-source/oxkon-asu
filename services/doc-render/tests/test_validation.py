"""validate_dataset: схема, ссылочная целостность фото, справочники, категории."""

import copy
import json

import pytest
from conftest import GOLDEN_PATH

from app.domain.dictionaries import CATEGORY_TS, DEFECT_CAUSES, SYSTEM_PROFILES
from app.domain.validation import SCHEMA_PATH, validate_dataset


def only_error(errors: list[str]) -> str:
    assert len(errors) == 1, errors

    return errors[0]


def test_golden_dataset_is_valid(dataset):
    assert validate_dataset(dataset) == []


def test_dangling_photo_reference_in_construction(dataset):
    dataset["constructions"][0]["photo_ids"] = [999]

    assert "constructions[0].photo_ids: ссылка на несуществующее фото № 999" in validate_dataset(
        dataset
    )


def test_dangling_photo_reference_in_ledger(dataset):
    construction = next(item for item in dataset["constructions"] if item.get("ledger"))
    construction["ledger"]["photo_ids"] = [404]

    assert any("несуществующее фото № 404" in error for error in validate_dataset(dataset))


def test_dangling_photo_reference_in_system(dataset):
    dataset["systems"][0]["photo_ids"] = [777]

    assert "systems[0].photo_ids: ссылка на несуществующее фото № 777" in validate_dataset(dataset)


def test_duplicate_photo_id(dataset):
    dataset["photos"].append(copy.deepcopy(dataset["photos"][0]))

    assert "photos[16].id: дублирующийся номер фото 1" in validate_dataset(dataset)


def test_overall_category_better_than_worst_load_bearing(dataset):
    # Худшая несущая конструкция в golden — аварийная; итог «работоспособное».
    dataset["overall"]["category"] = "serviceable"

    error = only_error(validate_dataset(dataset))

    assert error.startswith("overall.category:")
    assert "аварийное" in error


def test_overall_category_may_be_worse_than_constructions(dataset):
    """Запас в худшую сторону — не ошибка: правило односторонее."""
    for construction in dataset["constructions"]:
        if construction.get("load_bearing"):
            construction["category"] = "serviceable"

    assert validate_dataset(dataset) == []


def test_non_load_bearing_construction_does_not_drive_the_rule(dataset):
    dataset["overall"]["category"] = "serviceable"

    for construction in dataset["constructions"]:
        load_bearing = construction.get("load_bearing")
        construction["category"] = "serviceable" if load_bearing else "emergency"

    assert validate_dataset(dataset) == []


@pytest.mark.parametrize(
    "mutate, bad_value",
    [
        (lambda data: data["overall"].__setitem__("category", "excellent"), "excellent"),
        (lambda data: data["constructions"][0].__setitem__("category", "so_so"), "so_so"),
        (lambda data: data["constructions"][0]["defects"][0].__setitem__("cause", "aliens"), "aliens"),
        (lambda data: data["systems"][0].__setitem__("type", "telepathy"), "telepathy"),
    ],
)
def test_foreign_enum_values_are_rejected(dataset, mutate, bad_value):
    mutate(dataset)
    errors = validate_dataset(dataset)

    assert any(bad_value in error for error in errors), errors


def test_unknown_norm_reference_is_rejected(dataset):
    """Ссылки на нормы enum'ом не описаны — их держит только NORM_REGISTRY."""
    dataset["climate"]["sp_ref"] = "sp_nonexistent"

    assert only_error(validate_dataset(dataset)).startswith(
        "climate.sp_ref: значение «sp_nonexistent» отсутствует в справочнике NORM_REGISTRY"
    )


def test_appendix_letter_outside_gost_row_is_rejected(dataset):
    """Ряд ГОСТ Р 2.105 без Ё, И, Й, О, Ч, Ь, Ы, Ъ — буква «И» недопустима."""
    dataset["scans"][0]["letter"] = "И"

    assert any("scans[0].letter" in error for error in validate_dataset(dataset))


@pytest.mark.parametrize("block", ["photos", "constructions", "overall", "climate"])
def test_missing_required_block(dataset, block):
    dataset.pop(block)
    errors = validate_dataset(dataset)

    assert any(block in error for error in errors), errors


def test_missing_required_field_inside_construction(dataset):
    dataset["constructions"][0].pop("recommendation")

    assert any("recommendation" in error for error in validate_dataset(dataset))


def _schema_enum(*path: str) -> set[str]:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    node = schema

    for part in path:
        node = node[part]

    return set(node["enum"])


@pytest.mark.parametrize(
    "path, registry, title",
    [
        (("$defs", "category"), CATEGORY_TS, "CATEGORY_TS"),
        (("$defs", "cause"), DEFECT_CAUSES, "DEFECT_CAUSES"),
        (("$defs", "system", "properties", "type"), SYSTEM_PROFILES, "SYSTEM_PROFILES"),
    ],
)
def test_schema_enums_match_python_dictionaries(path, registry, title):
    """Защита от дрейфа: схема и справочники лежат в разных файлах."""
    assert _schema_enum(*path) == set(registry), title


def test_schema_path_points_at_the_committed_schema():
    assert SCHEMA_PATH.is_file()
    assert SCHEMA_PATH == GOLDEN_PATH.parents[1] / "object-dataset.schema.json"
