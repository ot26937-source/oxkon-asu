"""Маппер: датасет объекта → контекст шаблона ТЗК.

Чистая функция: на вход — валидный датасет (см. app/domain/validation.py),
на выход — словарь для docxtpl и список предупреждений. Здесь считается всё
вычислимое (шифры, падежи, нумерация, итоги, форматирование чисел и дат),
шаблон только отображает готовые строки.

Категория технического состояния никогда не выводится из дефектов: она берётся
из датасета и разворачивается в именительный/предложный падеж по справочнику.

Картинки маппер не грузит: на их месте стоит ImageSlot, который подставляет
app/rendering.py — так маппер остаётся чистым и тестируемым.
"""

from dataclasses import dataclass
from typing import Any, Iterable

from .domain.dictionaries import (
    APPENDIX_A_NORMS,
    BIBLIOGRAPHY_NORMS,
    CATEGORY_TS,
    DEFECT_CAUSES,
    NORM_REGISTRY,
    PASSPORT_ROWS,
    SYSTEM_PROFILES,
    VERDICT_NORM_KEY,
    WEAR_ROWS,
)

# Ширины изображений (мм) — под поля портретной секции 210 − 26 − 9,4 ≈ 174 мм.
PHOTO_WIDTH_MM = 170.0
PHOTO_WIDTH_PAIR_MM = 140.0
LEDGER_THUMB_WIDTH_MM = 38.0
TITLE_PHOTO_WIDTH_MM = 120.0

# Лист-скан: картинка во всю рамку. Высота ограничена полем печати секции
# приложений (297 − 12,5 верх − 37,5 низ = 247 мм) за вычетом места под подпись,
# иначе портретный скан A4 при ширине 170 мм уезжает на следующую страницу.
SCAN_WIDTH_MM = 170.0
SCAN_HEIGHT_MM = 225.0

# Приложения, которые шаблон печатает сам; их буквы в scans[] заняты.
GENERATED_APPENDIX_LETTERS = ("А", "В", "Г", "Д", "Е", "Ж", "З")

# Поле «наименование раздела» штампа формы 3 (ГОСТ Р 21.101).
SECTION_NAME = "Техническое заключение"

EMPTY = "-"

MONTHS = (
    "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
)

# Признаки подразделов методики (раздел 3) по материалам конструкций.
# В датасете отдельного поля нет; состав определяется по материалам —
# см. отчёт этапа 2в: кандидат на явный блок methodology в схеме v0.2.
MATERIAL_MARKERS = {
    "has_concrete": ("бетон",),
    "has_masonry": ("кирпич", "камен", "блок"),
    "has_metal": ("метал", "сталь", "стальн"),
    "has_timber": ("дерев", "древес"),
}

# Причины, включающие подблок методики о динамическом (силовом) воздействии.
SVO_CAUSES = ("dynamic_impact", "combat_actions")


@dataclass(frozen=True)
class ImageSlot:
    """Место под картинку в контексте; разрешается на этапе рендера."""

    width_mm: float
    photo_id: int | None = None
    asset_id: str | None = None
    max_height_mm: float | None = None


# --- форматтеры ------------------------------------------------------------


def fmt_number(value: Any, digits: int | None = None) -> str:
    """Число в русском написании: десятичная запятая, без хвостовых нулей."""
    if value is None:
        return EMPTY

    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return str(value)

    if digits is not None:
        text = f"{value:.{digits}f}"
    elif float(value).is_integer():
        text = str(int(value))
    else:
        text = f"{value:.3f}".rstrip("0").rstrip(".")

    return text.replace(".", ",")


def fmt_date(value: str | None) -> str:
    """ISO-дата → «14.08.2019 г.»."""
    if not value:
        return EMPTY

    year, month, day = value.split("-")

    return f"{day}.{month}.{year} г."


def fmt_month(value: str | None) -> str:
    """ISO-месяц → «Ноябрь 2024 г.»."""
    if not value:
        return EMPTY

    year, month = value.split("-")

    return f"{MONTHS[int(month) - 1]} {year} г."


def fmt_load(load: dict | None) -> str:
    """Нагрузка в обеих единицах: «1,5 кПа (150 кг/м²)»."""
    if not load:
        return EMPTY

    return f"{fmt_number(load['kpa'])} кПа ({fmt_number(load['kgf_m2'])} кг/м²)"


def norm_designation(key: str) -> str:
    return NORM_REGISTRY[key]["designation"]


def norm_title(key: str) -> str:
    norm = NORM_REGISTRY[key]
    title = norm["title"]

    if not title or title == norm["designation"]:
        return norm["designation"]

    return f"{norm['designation']} «{title}»"


def join_norms(keys: Iterable[str], default: str = EMPTY) -> str:
    designations = [norm_designation(key) for key in keys]

    return ", ".join(designations) if designations else default


def strip_verdict_prefix(text: str | None) -> str:
    """«Вывод: …» → «…»: слово «Вывод» уже напечатано в шаблоне."""
    if not text:
        return EMPTY

    stripped = text.strip()

    if stripped.lower().startswith("вывод:"):
        stripped = stripped[len("вывод:") :].strip()

    return stripped


def strip_dot(text: str | None) -> str:
    """Точка в конце ставится шаблоном."""
    if not text:
        return EMPTY

    return text.strip().rstrip(".")


def photo_range(photo_ids: list[int]) -> str:
    """Сквозные номера фото → «№ 5» / «№№ 5, 7–9»."""
    if not photo_ids:
        return "—"

    numbers = sorted(photo_ids)
    groups: list[tuple[int, int]] = []

    for number in numbers:
        if groups and number == groups[-1][1] + 1:
            groups[-1] = (groups[-1][0], number)
        else:
            groups.append((number, number))

    parts = [str(start) if start == end else f"{start}–{end}" for start, end in groups]
    prefix = "№" if len(numbers) == 1 else "№№"

    return f"{prefix} {', '.join(parts)}"


def causes_text(causes: Iterable[str], free_text: str | None = None) -> str:
    parts = [DEFECT_CAUSES[key] for key in causes]

    if free_text:
        parts.append(free_text.strip())

    if not parts:
        return EMPTY

    text = "; ".join(parts)

    return text[0].upper() + text[1:]


# --- блоки контекста -------------------------------------------------------


def _doc(dataset: dict) -> dict:
    doc = dataset["doc"]
    code = doc["object_code"]

    return {
        "object_code": code,
        "cipher": doc.get("cipher") or f"{code}-ТЗК",
        "cipher_sp": doc.get("cipher_sp") or f"{code}-ТЗК-СП",
        "stage": doc["stage"],
        "city": doc["city"],
        "year": doc["year"],
        "section_name": SECTION_NAME,
    }


def _contractor(dataset: dict) -> dict:
    contractor = dataset["contractor"]
    cert = contractor.get("sro_cert", {})

    return {
        "name_full": contractor["name_full"],
        "address": contractor.get("address", EMPTY),
        "ogrn": contractor.get("ogrn", EMPTY),
        "inn": contractor.get("inn", EMPTY),
        "kpp": contractor.get("kpp", EMPTY),
        "sro_cert": {
            "number": cert.get("number", EMPTY),
            "date": fmt_date(cert.get("date")),
        },
        "director": contractor["director"],
    }


def _staff(dataset: dict) -> dict:
    roles = {
        item["role"]: item["surname"]
        for item in dataset["contractor"].get("staff", [])
    }

    return {
        "gip": roles.get("gip", ""),
        "developer": roles.get("developer", ""),
        "checker": roles.get("checker", ""),
        "ncontr": roles.get("norm_control", ""),
    }


def _object(dataset: dict) -> dict:
    obj = dataset["object"]
    full_name = obj.get("full_name") or (
        f"{obj['type_name']}, расположенный по адресу: {obj['address']}"
    )
    asset_id = obj.get("photo_asset_id")

    return {
        "type_name": obj["type_name"],
        "address": obj["address"],
        "full_name": full_name,
        "photo": ImageSlot(TITLE_PHOTO_WIDTH_MM, asset_id=asset_id) if asset_id else "",
    }


def _survey(dataset: dict) -> dict:
    survey = dataset["survey"]
    period = survey["period"]
    period_text = fmt_month(period["from"])

    if period["to"] != period["from"]:
        period_text = f"{period_text} – {fmt_month(period['to'])}"

    targets = [
        f"{target['text']} (при необходимости)" if target.get("if_needed") else target["text"]
        for target in survey.get("targets", [])
    ]

    return {
        "basis": strip_dot(survey.get("basis")),
        "period_text": period_text,
        "goal": strip_dot(survey.get("purpose")),
        "targets": targets,
    }


def _climate(dataset: dict) -> dict:
    climate = dataset["climate"]

    return {
        "region": climate["region"],
        "sp_ref": norm_designation(climate.get("sp_ref", "sp_20_13330")),
        "snow_district": climate["snow_district"],
        "snow_load": fmt_load(climate["snow_load"]),
        "wind_district": climate["wind_district"],
        "wind_load": fmt_load(climate["wind_load"]),
    }


def _building(dataset: dict) -> dict:
    building = dataset["building"]
    dims = building["dims_axes"]
    basement = building.get("basement", {})

    if basement.get("exists"):
        height = basement.get("height")
        basement_text = (
            f"Имеется, высота {fmt_number(height)} м" if height else "Имеется"
        )
    else:
        basement_text = "Отсутствует"

    return {
        "floors": building["floors"],
        "structural_type": building["structural_type"],
        "plan_form": building["plan_form"],
        "dims_axes": f"{fmt_number(dims['l'])} × {fmt_number(dims['w'])}",
        "length": fmt_number(dims["l"]),
        "width": fmt_number(dims["w"]),
        "height": fmt_number(building["height"]),
        "floor_height": fmt_number(building.get("floor_height")),
        "volume": fmt_number(building["volume"]),
        "year_built": building["year_built"],
        "year_project": building.get("year_project", EMPTY),
        "project_type": building["project_type"],
        "basement": basement_text,
        "reconstructions": building.get("reconstructions", EMPTY),
        "responsibility": building["responsibility"],
        "fire_resistance": building.get("fire_resistance", EMPTY),
        "fire_class": building.get("fire_class", EMPTY),
        "height_config": building.get("height_config", EMPTY),
        "scheme": building.get("scheme_ref", EMPTY),
        "passport_date": fmt_date(building["passport_date"]),
        "owner": {
            "name": building["owner"]["name"],
            "address": building["owner"].get("address", EMPTY),
        },
        # Строки паспорта 37–42 заполняются только для уникальных объектов.
        "period_long": EMPTY,
        "period_cross": EMPTY,
        "decrement_long": EMPTY,
        "decrement_cross": EMPTY,
        "tilt_long": EMPTY,
        "tilt_cross": EMPTY,
    }


def _passport_material_labels() -> dict[str, str]:
    labels: dict[str, str] = {}

    for row in PASSPORT_ROWS:
        path = row.get("path") or ""

        if path.startswith("materials."):
            labels[path.split(".", 1)[1]] = row["label"]

    return labels


def _wear_labels() -> dict[str, str]:
    return {row["key"]: row["item"] or row["group"] for row in WEAR_ROWS}


def _materials(dataset: dict, warnings: list[str]) -> tuple[dict, list[dict]]:
    materials = dataset["materials"]
    passport_labels = _passport_material_labels()
    wear_labels = _wear_labels()
    titles = {item["key"]: item["title"] for item in dataset["constructions"]}

    values = {key: materials.get(key, EMPTY) for key in passport_labels}
    blocks: list[dict] = []

    for key, text in materials.items():
        label = passport_labels.get(key) or titles.get(key) or wear_labels.get(key)

        if not label:
            warnings.append(
                f"materials.{key}: нет наименования элемента (нет ни в паспорте, "
                f"ни среди конструкций) — блок не попал в раздел 2.3"
            )
            continue

        blocks.append({"label": label, "text": strip_dot(text)})

    return values, blocks


def _engineering(dataset: dict) -> dict:
    engineering = dataset["building"].get("engineering", {})
    keys = (
        ("heating", "heating"),
        ("ventilation", "ventilation"),
        ("conditioning", "conditioning"),
        ("water", "water"),
        ("sewer", "sewer"),
        ("tech_pipes", "process_pipes"),
        ("electro", "electro"),
        ("fire", "fire_safety"),
    )

    return {name: engineering.get(source) or EMPTY for name, source in keys}


def _methodology(dataset: dict) -> dict:
    haystack = " ".join(dataset["materials"].values()).lower()
    flags = {
        flag: any(marker in haystack for marker in markers)
        for flag, markers in MATERIAL_MARKERS.items()
    }
    causes = set(dataset["overall"].get("causes", []))

    for item in [*dataset["constructions"], *dataset.get("systems", [])]:
        causes.update(defect["cause"] for defect in item.get("defects", []) if "cause" in defect)
        causes.update(item.get("ledger", {}).get("causes", []))

    flags["has_svo"] = any(cause in causes for cause in SVO_CAUSES)

    return flags


def _cross_refs(construction: dict) -> dict:
    refs = construction.get("cross_refs", {})
    out: dict[str, Any] = {"strength": None, "thermal": None, "structural": None}

    if "strength" in refs:
        out["strength"] = {"class_fact": refs["strength"]["class_fact"]}

    if "thermal" in refs:
        out["thermal"] = {
            "text": "соответствует требуемому значению"
            if refs["thermal"]["ok"]
            else "не соответствует требуемому значению"
        }

    if "structural" in refs:
        out["structural"] = {
            "text": "обеспечена" if refs["structural"]["ok"] else "не обеспечена"
        }

    return out


def _defect(defect: dict) -> dict:
    """Дефект: причина из справочника, свободная формулировка — в дополнение."""
    parts = []

    if "cause" in defect:
        parts.append(DEFECT_CAUSES[defect["cause"]])

    if defect.get("cause_text"):
        parts.append(defect["cause_text"].strip())

    return {"text": strip_dot(defect["text"]), "cause": "; ".join(parts) or None}


def _constructions(dataset: dict, warnings: list[str]) -> list[dict]:
    items = []

    for construction in dataset["constructions"]:
        category = construction["category"]
        photo_ids = construction.get("photo_ids", [])

        if not photo_ids:
            warnings.append(
                f"constructions[{construction['key']}].photo_ids: фотоматериалы не заданы, "
                f"ссылка на Приложение В в разделе 5 останется без номеров"
            )

        items.append(
            {
                "key": construction["key"],
                "title": construction["title"],
                "description": construction["description"],
                "defects": [_defect(defect) for defect in construction.get("defects", [])],
                "category": CATEGORY_TS[category]["nominative"],
                "category_prep": CATEGORY_TS[category]["prepositional"],
                "wear_percent": fmt_number(construction.get("wear_percent"))
                if construction.get("wear_percent") is not None
                else None,
                "cross_refs": _cross_refs(construction),
                "notes": construction.get("notes", []),
                "recommendation": construction["recommendation"],
                "recommendation_steps": construction.get("recommendation_steps", []),
                "photo_range": photo_range(photo_ids),
            }
        )

    return items


def _systems(dataset: dict, warnings: list[str]) -> list[dict]:
    items = []

    for index, system in enumerate(dataset.get("systems", []), start=1):
        profile = SYSTEM_PROFILES[system["type"]]
        category = system["category"]
        title = system.get("title") or profile["title"]

        if "sp454" in system:
            warnings.append(
                f"systems[{system['type']}].sp454: балльная таблица СП 454.1325800.2019 "
                f"в шаблоне v0.x не предусмотрена (открытый вопрос 1) — блок не напечатан"
            )

        items.append(
            {
                "title": title,
                "narrative": system["narrative"],
                "params": [
                    {"label": param["label"], "value": param["value"]}
                    for param in system.get("params", [])
                ],
                "table_no": f"6.{index}",
                "table_title": title,
                "defects": [
                    {"text": strip_dot(defect["text"])} for defect in system.get("defects", [])
                ],
                "wear_percent": fmt_number(system.get("wear_percent"))
                if system.get("wear_percent") is not None
                else None,
                "category": CATEGORY_TS[category]["nominative"],
                "category_prep": CATEGORY_TS[category]["prepositional"],
                "recommendations": system["recommendations"],
            }
        )

    return items


def _photo_sheets(dataset: dict) -> list[dict]:
    """Фотолисты: 1–2 фото на лист (канон образца B)."""
    photos = sorted(dataset["photos"], key=lambda photo: photo["id"])
    sheets: list[dict] = []

    for start in range(0, len(photos), 2):
        chunk = photos[start : start + 2]
        width = PHOTO_WIDTH_MM if len(chunk) == 1 else PHOTO_WIDTH_PAIR_MM
        sheets.append(
            {
                "photos": [
                    {
                        "id": photo["id"],
                        "caption": strip_dot(photo["caption"]),
                        "image": ImageSlot(width, photo_id=photo["id"]),
                    }
                    for photo in chunk
                ]
            }
        )

    return sheets


def _scans(dataset: dict, warnings: list[str]) -> list[dict]:
    """Приложения-сканы (Б, К, Л): шмуцтитул + по листу на изображение.

    Ориентация листа не переключается: секция приложений портретная, а разрывы
    секций внутри цикла docxtpl расставить не может. Альбомный чертёж поэтому
    печатается на портретном листе по ширине рамки.
    """
    appendices = []

    for appendix in dataset.get("scans", []):
        letter = appendix["letter"]

        if letter in GENERATED_APPENDIX_LETTERS:
            warnings.append(
                f"scans[{letter}]: буква занята приложением, которое шаблон печатает "
                f"сам — в томе будет два «Приложения {letter}»"
            )

        appendices.append(
            {
                "letter": letter,
                "title": appendix["title"],
                "images": [
                    {
                        "image": ImageSlot(
                            SCAN_WIDTH_MM,
                            asset_id=image["asset_id"],
                            max_height_mm=SCAN_HEIGHT_MM,
                        ),
                        "caption": strip_dot(image["caption"]) if image.get("caption") else "",
                    }
                    for image in appendix["images"]
                ],
            }
        )

    return appendices


def _ledger(dataset: dict) -> list[dict]:
    """Ведомость дефектов (Прил. Г): 1 запись = 1 группа конструкций."""
    rows = []

    for construction in dataset["constructions"]:
        ledger = construction.get("ledger")

        if not ledger:
            continue

        rows.append(
            {
                "location": ledger["location"],
                "drawing_sheets": ledger.get("drawing_sheets", ""),
                "photos": [
                    ImageSlot(LEDGER_THUMB_WIDTH_MM, photo_id=photo_id)
                    for photo_id in ledger.get("photo_ids", [])
                ],
                "category": CATEGORY_TS[construction["category"]]["nominative"],
                "defects_text": ledger["defects_text"],
                "causes_text": causes_text(
                    ledger.get("causes", []), ledger.get("causes_text")
                ),
                "actions": ledger["actions"],
            }
        )

    return rows


def _strength(dataset: dict) -> dict:
    strength = dataset.get("strength")

    if not strength:
        return {
            "object": EMPTY,
            "norms": EMPTY,
            "devices": EMPTY,
            "rows": [],
            "summary": [],
            "conclusion": EMPTY,
        }

    devices = []

    for device in strength.get("devices", []):
        parts = [device["name"]]

        if device.get("serial"):
            parts.append(f"зав. № {device['serial']}")

        if device.get("verification"):
            parts.append(device["verification"])

        devices.append(", ".join(parts))

    summary = strength.get("summary") or ""

    return {
        "object": strip_dot(strength.get("control_object")),
        "norms": join_norms(strength.get("norm_refs", [])),
        "devices": "; ".join(devices) if devices else EMPTY,
        "rows": [
            {
                "element": row["element"],
                "location": row["location"],
                "direction": row.get("direction", EMPTY),
                "strength": fmt_number(row["strength_mpa"], 1),
                "mark_fact": row.get("grade_fact", EMPTY),
                "mark_project": row.get("grade_project", EMPTY),
            }
            for row in strength["rows"]
        ],
        "summary": [line.strip() for line in summary.split("\n") if line.strip()],
        "conclusion": strip_verdict_prefix(strength["conclusion"]),
    }


def _thermal(dataset: dict, warnings: list[str]) -> list[dict]:
    variants = []

    for index, variant in enumerate(dataset.get("thermal", [])):
        inputs = variant["inputs"]
        gsop = (inputs["t_indoor"] - inputs["t_heating_avg"]) * inputs["heating_days"]
        r_required = inputs["a"] * gsop + inputs["b"]
        alpha_int = inputs.get("alpha_int")
        alpha_ext = inputs.get("alpha_ext")
        r_fact = sum(layer["delta_m"] / layer["lambda"] for layer in variant["layers"])

        if alpha_int:
            r_fact += 1 / alpha_int

        if alpha_ext:
            r_fact += 1 / alpha_ext

        computed_ok = r_fact >= r_required
        ok = variant.get("ok", computed_ok)

        if ok != computed_ok:
            warnings.append(
                f"thermal[{index}].ok: значение датасета ({ok}) расходится с расчётом "
                f"R_факт={r_fact:.2f} и R_тр={r_required:.2f}; напечатано значение датасета"
            )

        comparison = "≥" if ok else "<"
        variants.append(
            {
                "title": variant["variant_title"],
                "norms": join_norms(variant.get("sp_refs", [])),
                "inputs": _thermal_inputs(inputs),
                "layers": [
                    {
                        "name": layer["name"]
                        + (f" ({layer['gost']})" if layer.get("gost") else ""),
                        "delta": fmt_number(layer["delta_m"]),
                        "rho": fmt_number(layer.get("rho")),
                        "lambda_": fmt_number(layer["lambda"]),
                    }
                    for layer in variant["layers"]
                ],
                "gsop": fmt_number(gsop, 0),
                "r_required": fmt_number(r_required, 2),
                "r_fact": fmt_number(r_fact, 2),
                "verdict": (
                    "требуемое сопротивление теплопередаче "
                    + ("обеспечено" if ok else "не обеспечено")
                    + f" ({fmt_number(r_fact, 2)} {comparison} {fmt_number(r_required, 2)} м²·°C/Вт)"
                ),
            }
        )

    return variants


def _thermal_inputs(inputs: dict) -> list[dict]:
    rows = [
        ("Расчётная температура внутреннего воздуха t_в, °C", fmt_number(inputs["t_indoor"]), "ГОСТ 30494-2011"),
        (
            "Средняя температура наружного воздуха отопительного периода t_от, °C",
            fmt_number(inputs["t_heating_avg"]),
            norm_designation("sp_131_13330"),
        ),
        (
            "Продолжительность отопительного периода z_от, сут",
            fmt_number(inputs["heating_days"]),
            norm_designation("sp_131_13330"),
        ),
        ("Коэффициент a", fmt_number(inputs["a"]), norm_designation("sp_50_13330")),
        ("Коэффициент b", fmt_number(inputs["b"]), norm_designation("sp_50_13330")),
    ]

    if inputs.get("alpha_int"):
        rows.append(
            (
                "Коэффициент теплоотдачи внутренней поверхности α_в, Вт/(м²·°C)",
                fmt_number(inputs["alpha_int"]),
                norm_designation("sp_50_13330"),
            )
        )

    if inputs.get("alpha_ext"):
        rows.append(
            (
                "Коэффициент теплоотдачи наружной поверхности α_н, Вт/(м²·°C)",
                fmt_number(inputs["alpha_ext"]),
                norm_designation("sp_50_13330"),
            )
        )

    if inputs.get("construction"):
        rows.insert(0, ("Ограждающая конструкция", inputs["construction"], "Обследование"))

    return [{"param": param, "value": value, "source": source} for param, value, source in rows]


def _structural(dataset: dict) -> list[dict]:
    calcs = []

    for calc in dataset.get("structural", []):
        loads = []
        total = 0.0

        for load in calc.get("loads", []):
            design = load.get("design")

            if design is None:
                design = load["normative"] * load["gamma_f"]

            total += design
            loads.append(
                {
                    "name": load["name"],
                    "normative": fmt_number(load["normative"], 2),
                    "gamma_f": fmt_number(load["gamma_f"]),
                    "design": fmt_number(design, 2),
                }
            )

        calcs.append(
            {
                "title": calc["title"],
                "norms": join_norms(calc.get("norm_refs", [])),
                "inputs": [
                    {
                        "param": item["param"],
                        "value": item["value"],
                        "source": item.get("source", EMPTY),
                    }
                    for item in calc.get("inputs", [])
                ],
                "loads": loads,
                "loads_total": fmt_number(total, 2),
                "checks": [{"text": check["text"]} for check in calc.get("checks", [])],
                "result_table": [
                    {
                        "param": row["param"],
                        "requirement": row["requirement"],
                        "value": row["value"],
                        "verdict": "соответствует" if row["ok"] else "не соответствует",
                    }
                    for row in calc.get("result_table", [])
                ],
                "conclusion": strip_verdict_prefix(calc["conclusion"]),
            }
        )

    return calcs


def _wear(dataset: dict, warnings: list[str]) -> dict:
    wear = dataset.get("wear")

    if not wear:
        return {"rows": [], "total": EMPTY, "conclusion": EMPTY}

    rows = []
    total = 0.0

    for row in wear["rows"]:
        weight_calc = row["weight_group"] * row["weight_item"] / 100
        weighted = weight_calc * row["wear_pct"] / 100
        total += weighted
        name = f"{row['group']}. {row['item']}" if row.get("item") else row["group"]
        rows.append(
            {
                "name": name,
                "weight_group": fmt_number(row["weight_group"]),
                "weight_element": fmt_number(row["weight_item"]),
                "weight_calc": fmt_number(weight_calc, 1),
                "wear_pct": fmt_number(row["wear_pct"]),
                "wear_weighted": fmt_number(weighted, 1),
            }
        )

    computed = round(total, 1)
    stated = wear.get("total")

    if stated is not None and abs(stated - computed) > 0.1:
        warnings.append(
            f"wear.total: значение датасета {fmt_number(stated, 1)} % расходится "
            f"с расчётом {fmt_number(computed, 1)} %; напечатан расчёт"
        )

    return {
        "rows": rows,
        "total": fmt_number(computed, 1),
        "conclusion": strip_verdict_prefix(wear.get("conclusion")),
    }


def build_context(dataset: dict) -> tuple[dict, list[str]]:
    """Датасет → контекст шаблона ТЗК и предупреждения о потерях данных."""
    warnings: list[str] = []
    materials, materials_blocks = _materials(dataset, warnings)
    overall = dataset["overall"]

    context = {
        "doc": _doc(dataset),
        "contractor": _contractor(dataset),
        "staff": _staff(dataset),
        "customer": {"name": dataset["customer"]["name"]},
        "object": _object(dataset),
        "survey": _survey(dataset),
        "climate": _climate(dataset),
        "building": _building(dataset),
        "materials": materials,
        "materials_blocks": materials_blocks,
        "eng": _engineering(dataset),
        "norms": {
            "gost31937": norm_designation(VERDICT_NORM_KEY),
            "sp13102": norm_designation("sp_13_102"),
        },
        "methodology": _methodology(dataset),
        "appendix_a": [{"title": norm_title(key)} for key in APPENDIX_A_NORMS],
        "literature": [norm_title(key) for key in BIBLIOGRAPHY_NORMS],
        "constructions": _constructions(dataset, warnings),
        "systems": _systems(dataset, warnings),
        "photo_sheets": _photo_sheets(dataset),
        "ledger": _ledger(dataset),
        "strength": _strength(dataset),
        "thermal": _thermal(dataset, warnings),
        "structural": _structural(dataset),
        "wear": _wear(dataset, warnings),
        "scans": _scans(dataset, warnings),
        "overall": {
            "category": CATEGORY_TS[overall["category"]]["nominative"],
            "hazard": overall.get("hazard_impact", EMPTY),
        },
    }

    return context, warnings
