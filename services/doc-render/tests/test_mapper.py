"""Маппер датасет→контекст: вычислимое считается, категория не выдумывается."""

import math

import pytest

from app.domain.dictionaries import CATEGORY_TS, DEFECT_CAUSES
from app.mapper import build_context, fmt_load, fmt_month, fmt_number, photo_range


def test_cipher_computed_from_object_code(dataset):
    dataset["doc"].pop("cipher")
    dataset["doc"].pop("cipher_sp")

    context, _ = build_context(dataset)

    assert context["doc"]["cipher"] == "1-03018-ТЗК"
    assert context["doc"]["cipher_sp"] == "1-03018-ТЗК-СП"


def test_category_comes_from_dataset_in_both_cases(dataset):
    context, _ = build_context(dataset)

    for source, mapped in zip(dataset["constructions"], context["constructions"]):
        category = CATEGORY_TS[source["category"]]
        assert mapped["category"] == category["nominative"]
        assert mapped["category_prep"] == category["prepositional"]

    for source, mapped in zip(dataset["systems"], context["systems"]):
        assert mapped["category"] == CATEGORY_TS[source["category"]]["nominative"]

    assert context["overall"]["category"] == CATEGORY_TS[dataset["overall"]["category"]]["nominative"]


def test_ledger_category_equals_construction_category(dataset):
    context, _ = build_context(dataset)
    expected = [
        CATEGORY_TS[construction["category"]]["nominative"]
        for construction in dataset["constructions"]
        if construction.get("ledger")
    ]

    assert [row["category"] for row in context["ledger"]] == expected


def test_causes_render_from_dictionary(dataset):
    context, _ = build_context(dataset)
    defect = dataset["constructions"][0]["defects"][0]

    assert context["constructions"][0]["defects"][0]["cause"] == DEFECT_CAUSES[defect["cause"]]


@pytest.mark.parametrize(
    "ids, expected",
    [([], "—"), ([5], "№ 5"), ([5, 6, 7], "№№ 5–7"), ([9, 5, 6, 7], "№№ 5–7, 9")],
)
def test_photo_range(ids, expected):
    assert photo_range(ids) == expected


def test_photo_sheets_cover_every_photo(dataset):
    context, _ = build_context(dataset)
    sheets = context["photo_sheets"]
    ids = [photo["id"] for sheet in sheets for photo in sheet["photos"]]

    assert len(sheets) == math.ceil(len(dataset["photos"]) / 2)
    assert ids == sorted(photo["id"] for photo in dataset["photos"])


def test_scan_appendices_carry_every_image(dataset):
    context, _ = build_context(dataset)

    assert [appendix["letter"] for appendix in context["scans"]] == ["Б", "К", "Л"]
    assert [len(appendix["images"]) for appendix in context["scans"]] == [
        len(appendix["images"]) for appendix in dataset["scans"]
    ]
    assert all(
        image["image"].asset_id == source["asset_id"]
        for appendix, source_appendix in zip(context["scans"], dataset["scans"])
        for image, source in zip(appendix["images"], source_appendix["images"])
    )


def test_scan_letter_of_generated_appendix_warns(dataset):
    """Буквы А, В, Г, Д, Е, Ж, З печатает сам шаблон — совпадение даёт два приложения."""
    dataset["scans"][0]["letter"] = "Д"

    _, warnings = build_context(dataset)

    assert any(warning.startswith("scans[Д]") for warning in warnings)


def test_design_loads_and_total(dataset):
    context, _ = build_context(dataset)
    source = dataset["structural"][0]["loads"]
    mapped = context["structural"][0]["loads"]

    for load, row in zip(source, mapped):
        assert row["design"] == fmt_number(load["normative"] * load["gamma_f"], 2)

    total = sum(load["normative"] * load["gamma_f"] for load in source)
    assert context["structural"][0]["loads_total"] == fmt_number(total, 2)


def test_thermal_gsop_and_resistance(dataset):
    variant = dataset["thermal"][0]
    inputs = variant["inputs"]
    context, _ = build_context(dataset)
    mapped = context["thermal"][0]

    gsop = (inputs["t_indoor"] - inputs["t_heating_avg"]) * inputs["heating_days"]
    r_required = inputs["a"] * gsop + inputs["b"]
    r_fact = (
        1 / inputs["alpha_int"]
        + 1 / inputs["alpha_ext"]
        + sum(layer["delta_m"] / layer["lambda"] for layer in variant["layers"])
    )

    assert mapped["gsop"] == fmt_number(gsop, 0)
    assert mapped["r_required"] == fmt_number(r_required, 2)
    assert mapped["r_fact"] == fmt_number(r_fact, 2)
    assert "не обеспечено" in mapped["verdict"]


def test_wear_weighted_and_total(dataset):
    context, _ = build_context(dataset)
    rows = dataset["wear"]["rows"]
    total = 0.0

    for source, mapped in zip(rows, context["wear"]["rows"]):
        weight_calc = source["weight_group"] * source["weight_item"] / 100
        weighted = weight_calc * source["wear_pct"] / 100
        total += weighted
        assert mapped["weight_calc"] == fmt_number(weight_calc, 1)
        assert mapped["wear_weighted"] == fmt_number(weighted, 1)

    assert context["wear"]["total"] == fmt_number(round(total, 1), 1)
    assert context["wear"]["total"] == fmt_number(dataset["wear"]["total"], 1)


def test_wear_total_mismatch_warns(dataset):
    dataset["wear"]["total"] = 12.0

    _, warnings = build_context(dataset)

    assert any(warning.startswith("wear.total") for warning in warnings)


def test_formatters():
    assert fmt_number(62.4) == "62,4"
    assert fmt_number(11480.0) == "11480"
    assert fmt_month("2024-11") == "Ноябрь 2024 г."
    assert fmt_load({"kpa": 1.5, "kgf_m2": 150}) == "1,5 кПа (150 кг/м²)"


def test_survey_period_text(dataset):
    context, _ = build_context(dataset)

    assert context["survey"]["period_text"] == "Ноябрь 2024 г. – Декабрь 2024 г."


def test_system_tables_numbered_within_section_6(dataset):
    context, _ = build_context(dataset)

    assert [system["table_no"] for system in context["systems"]] == ["6.1", "6.2", "6.3", "6.4", "6.5"]


def test_sp454_block_reported_as_dropped(dataset):
    _, warnings = build_context(dataset)

    assert any("sp454" in warning for warning in warnings)


def test_appendix_and_literature_from_registry(dataset):
    context, _ = build_context(dataset)

    assert len(context["appendix_a"]) == 4
    assert len(context["literature"]) == 21
    assert context["norms"]["gost31937"] == "ГОСТ 31937-2024"
