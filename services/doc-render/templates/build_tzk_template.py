"""Сборщик DOCX-шаблона ТЗК (docxtpl/Jinja) — версия шаблона 0.1.

Шаблон не рисуется руками в Word, а собирается кодом: так он версионируется
в git, воспроизводим и проверяем.

    python build_tzk_template.py [--out tzk/main.docx]

Требования: python-docx>=1.2.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from docx import Document
from docx.document import Document as DocumentObject
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_ROW_HEIGHT_RULE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Mm, Pt, Twips

TEMPLATE_VERSION = "0.1"

# --------------------------------------------------------------------------
# низкоуровневые помощники
# --------------------------------------------------------------------------


def xml(fragment: str):
    """Разобрать фрагмент с объявленными пространствами имён w/v/o."""
    ns = (
        'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:v="urn:schemas-microsoft-com:vml" '
        'xmlns:o="urn:schemas-microsoft-com:office:office"'
    )
    return parse_xml(fragment.replace("@NS@", ns))


def add_p(container, style=None, align=None, runs=(), keep_with_next=False):
    """Абзац; каждый элемент runs — строка, (текст, 'СтильЗнака') или (текст, {...})."""
    p = container.add_paragraph(style=style)
    if align is not None:
        p.alignment = align
    if keep_with_next:
        p.paragraph_format.keep_with_next = True
    for spec in runs:
        if isinstance(spec, str):
            p.add_run(spec)
            continue
        text, fmt = spec
        if isinstance(fmt, str):
            p.add_run(text, style=fmt)
            continue
        r = p.add_run(text)
        if fmt.get("b"):
            r.bold = True
        if fmt.get("i"):
            r.italic = True
        if fmt.get("u"):
            r.underline = True
        if fmt.get("caps"):
            r.font.all_caps = True
        if fmt.get("sz"):
            r.font.size = Pt(fmt["sz"])
    return p


def tag(container, text, style=None):
    """Служебный абзац docxtpl ({%p ... %}) — тег обязан быть один в абзаце."""
    return add_p(container, style=style, runs=[text])


def page_break(container):
    p = container.add_paragraph()
    p.add_run().add_break(WD_BREAK.PAGE)
    return p


def add_field(paragraph, instr: str, placeholder: str = "1"):
    """Настоящее поле Word (PAGE/NUMPAGES/TOC) через w:fldChar."""
    paragraph._p.append(xml('<w:r %s><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>' % nsdecls("w")))
    paragraph._p.append(
        xml(
            '<w:r %s><w:instrText xml:space="preserve">%s</w:instrText></w:r>'
            % (nsdecls("w"), instr)
        )
    )
    paragraph._p.append(xml('<w:r %s><w:fldChar w:fldCharType="separate"/></w:r>' % nsdecls("w")))
    paragraph._p.append(xml('<w:r %s><w:t>%s</w:t></w:r>' % (nsdecls("w"), placeholder)))
    paragraph._p.append(xml('<w:r %s><w:fldChar w:fldCharType="end"/></w:r>' % nsdecls("w")))
    return paragraph


# --------------------------------------------------------------------------
# стили
# --------------------------------------------------------------------------

DOC_DEFAULTS = """<w:docDefaults @NS@>
  <w:rPrDefault><w:rPr>
    <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>
    <w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="ru-RU" w:eastAsia="ru-RU" w:bidi="ar-SA"/>
  </w:rPr></w:rPrDefault>
  <w:pPrDefault><w:pPr>
    <w:spacing w:after="0" w:line="276" w:lineRule="auto"/>
  </w:pPr></w:pPrDefault>
</w:docDefaults>"""

# styleId, w:type, w:name, default?, pPr, rPr
# Для встроенных стилей w:name — каноническое имя Word (по нему их опознаёт Word),
# для собственных стилей имя совпадает с styleId (по имени их находит python-docx).
STYLES: list[tuple[str, str, str, bool, str, str]] = [
    ("Normal", "paragraph", "Normal", True, '<w:jc w:val="both"/>', ""),
    ("DefaultParagraphFont", "character", "Default Paragraph Font", True, "", ""),
    ("TableNormal", "table", "Normal Table", True, "", ""),
    ("NoList", "numbering", "No List", True, "", ""),
    (
        "TzkBody",
        "paragraph",
        "TzkBody",
        False,
        '<w:ind w:firstLine="709"/><w:jc w:val="both"/><w:spacing w:after="0" w:line="276" w:lineRule="auto"/>',
        "",
    ),
    (
        "Heading1",
        "paragraph",
        "heading 1",
        False,
        '<w:keepNext/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
        '<w:spacing w:before="360" w:after="240"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>',
        '<w:b/><w:caps/>',
    ),
    (
        "Heading2",
        "paragraph",
        "heading 2",
        False,
        '<w:keepNext/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>'
        '<w:spacing w:before="240" w:after="120"/><w:ind w:firstLine="709"/><w:jc w:val="both"/>'
        '<w:outlineLvl w:val="1"/>',
        '<w:b/>',
    ),
    (
        "Heading3",
        "paragraph",
        "heading 3",
        False,
        '<w:keepNext/><w:numPr><w:ilvl w:val="2"/><w:numId w:val="1"/></w:numPr>'
        '<w:spacing w:before="200" w:after="100"/><w:ind w:firstLine="709"/><w:jc w:val="both"/>'
        '<w:outlineLvl w:val="2"/>',
        "",
    ),
    (
        "Heading4",
        "paragraph",
        "heading 4",
        False,
        '<w:keepNext/><w:numPr><w:ilvl w:val="3"/><w:numId w:val="1"/></w:numPr>'
        '<w:spacing w:before="200" w:after="100"/><w:ind w:firstLine="709"/><w:jc w:val="both"/>'
        '<w:outlineLvl w:val="3"/>',
        "",
    ),
    (
        "TzkAppendix",
        "paragraph",
        "TzkAppendix",
        False,
        '<w:keepNext/><w:spacing w:before="360" w:after="240"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>',
        '<w:b/><w:caps/>',
    ),
    (
        "TzkCover",
        "paragraph",
        "TzkCover",
        False,
        '<w:spacing w:before="3000" w:after="240"/><w:jc w:val="center"/>',
        '<w:b/><w:sz w:val="32"/>',
    ),
    (
        "TzkTableText",
        "paragraph",
        "TzkTableText",
        False,
        '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>',
        '<w:sz w:val="22"/>',
    ),
    (
        "TzkTableHead",
        "paragraph",
        "TzkTableHead",
        False,
        '<w:keepNext/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
        '<w:b/><w:sz w:val="22"/>',
    ),
    (
        "TzkCaption",
        "paragraph",
        "TzkCaption",
        False,
        '<w:spacing w:before="60" w:after="240" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
        '<w:sz w:val="22"/>',
    ),
    (
        "TzkImage",
        "paragraph",
        "TzkImage",
        False,
        '<w:spacing w:before="120" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
        "",
    ),
    (
        "TzkBullet",
        "paragraph",
        "TzkBullet",
        False,
        '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr><w:spacing w:after="0"/><w:jc w:val="both"/>',
        "",
    ),
    (
        "TzkNumbered",
        "paragraph",
        "TzkNumbered",
        False,
        '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr><w:spacing w:after="0"/><w:jc w:val="both"/>',
        "",
    ),
    (
        "TzkStamp",
        "paragraph",
        "TzkStamp",
        False,
        '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
        '<w:sz w:val="18"/>',
    ),
    (
        "TzkStampSmall",
        "paragraph",
        "TzkStampSmall",
        False,
        '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
        '<w:sz w:val="14"/>',
    ),
    ("TOC1", "paragraph", "toc 1", False, '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9639"/></w:tabs>'
     '<w:spacing w:after="0"/><w:jc w:val="left"/>', ""),
    ("TOC2", "paragraph", "toc 2", False, '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9639"/></w:tabs>'
     '<w:spacing w:after="0"/><w:ind w:left="284"/><w:jc w:val="left"/>', ""),
    ("TOC3", "paragraph", "toc 3", False, '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9639"/></w:tabs>'
     '<w:spacing w:after="0"/><w:ind w:left="567"/><w:jc w:val="left"/>', ""),
    (
        "TOCHeading",
        "paragraph",
        "TOC Heading",
        False,
        '<w:keepNext/><w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/>',
        '<w:b/><w:caps/>',
    ),
    ("Header", "paragraph", "header", False, '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="2"/>'),
    ("Footer", "paragraph", "footer", False, '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="2"/>'),
    ("Verdict", "character", "Verdict", False, "", '<w:b/>'),
    ("Recommendation", "character", "Recommendation", False, "", '<w:i/>'),
    ("RecommendationCritical", "character", "RecommendationCritical", False, "", '<w:b/><w:i/>'),
    ("KeyConclusion", "character", "KeyConclusion", False, "", '<w:u w:val="single"/>'),
]

TABLE_GRID = """<w:style w:type="table" w:styleId="TableGrid" @NS@>
  <w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/>
  <w:tblPr><w:tblBorders>
    <w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/>
  </w:tblBorders></w:tblPr>
</w:style>"""


def build_styles(doc) -> None:
    """Чистый набор стилей вместо 213 унаследованных."""
    styles_el = doc.styles.element
    for child in list(styles_el):
        styles_el.remove(child)
    styles_el.append(xml(DOC_DEFAULTS))
    for style_id, kind, name, is_default, ppr, rpr in STYLES:
        default = ' w:default="1"' if is_default else ""
        based = "" if style_id in ("Normal", "DefaultParagraphFont", "TableNormal", "NoList") else (
            '<w:basedOn w:val="DefaultParagraphFont"/>' if kind == "character" else '<w:basedOn w:val="Normal"/>'
        )
        styles_el.append(
            xml(
                '<w:style w:type="%s"%s w:styleId="%s" @NS@><w:name w:val="%s"/>%s<w:qFormat/>%s%s</w:style>'
                % (
                    kind,
                    default,
                    style_id,
                    name,
                    based,
                    ("<w:pPr>%s</w:pPr>" % ppr) if ppr else "",
                    ("<w:rPr>%s</w:rPr>" % rpr) if rpr else "",
                )
            )
        )
    styles_el.append(xml(TABLE_GRID))


# --------------------------------------------------------------------------
# нумерация
# --------------------------------------------------------------------------


def _heading_lvl(ilvl: int) -> str:
    text = ".".join("%%%d" % (i + 1) for i in range(ilvl + 1))
    return (
        '<w:lvl w:ilvl="%d"><w:start w:val="1"/><w:numFmt w:val="decimal"/>'
        '<w:pStyle w:val="Heading%d"/><w:suff w:val="space"/><w:lvlText w:val="%s"/>'
        '<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="0" w:firstLine="0"/></w:pPr></w:lvl>'
        % (ilvl, ilvl + 1, text)
    )


def build_numbering(doc) -> None:
    """Единая многоуровневая нумерация заголовков + один bullet + один decimal."""
    num_el = doc.part.numbering_part.element
    for child in list(num_el):
        num_el.remove(child)

    headings = "".join(_heading_lvl(i) for i in range(4))
    num_el.append(
        xml(
            '<w:abstractNum w:abstractNumId="0" @NS@><w:multiLevelType w:val="multilevel"/>%s</w:abstractNum>'
            % headings
        )
    )
    num_el.append(
        xml(
            '<w:abstractNum w:abstractNumId="1" @NS@><w:multiLevelType w:val="singleLevel"/>'
            '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="–"/>'
            '<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1069" w:hanging="360"/></w:pPr>'
            '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:hint="default"/></w:rPr>'
            "</w:lvl></w:abstractNum>"
        )
    )
    num_el.append(
        xml(
            '<w:abstractNum w:abstractNumId="2" @NS@><w:multiLevelType w:val="singleLevel"/>'
            '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1)"/>'
            '<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1069" w:hanging="360"/></w:pPr></w:lvl>'
            "</w:abstractNum>"
        )
    )
    for num_id, abstract_id in ((1, 0), (2, 1), (3, 2)):
        num_el.append(
            xml(
                '<w:num w:numId="%d" @NS@><w:abstractNumId w:val="%d"/></w:num>' % (num_id, abstract_id)
            )
        )


# --------------------------------------------------------------------------
# секции, рамка, штампы
# --------------------------------------------------------------------------

FRAME_TPL = (
    '<w:p @NS@><w:pPr><w:pStyle w:val="Header"/></w:pPr><w:r><w:pict>'
    '<v:rect id="tzk_frame_%s" o:allowincell="f" filled="f" strokecolor="black" strokeweight="2pt" '
    'style="position:absolute;margin-left:%smm;margin-top:%smm;width:%smm;height:%smm;'
    'z-index:-251658752;mso-position-horizontal-relative:page;mso-position-vertical-relative:page"/>'
    "</w:pict></w:r></w:p>"
)


def add_frame(header, key: str, page_w: float, page_h: float) -> None:
    """Рамка ГОСТ: 20 мм слева (подшивка), 5 мм с остальных сторон — один VML-прямоугольник."""
    for p in list(header.paragraphs):
        p._p.getparent().remove(p._p)
    header._element.append(
        xml(FRAME_TPL % (key, 20, 5, round(page_w - 25, 1), round(page_h - 10, 1)))
    )


def _fixed_table(container, rows: int, widths_mm: list[float], indent_tw: int):
    """Таблица с фиксированной раскладкой; indent_tw может быть отрицательным (штампы)."""
    if isinstance(container, DocumentObject):
        table = container.add_table(rows=rows, cols=len(widths_mm))
    else:
        table = container.add_table(rows=rows, cols=len(widths_mm), width=Mm(sum(widths_mm)))
    table.style = "Table Grid"
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    tbl_pr.insert_element_before(
        xml('<w:tblInd w:w="%d" w:type="dxa" @NS@/>' % indent_tw),
        "w:tblBorders", "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook",
        "w:tblCaption", "w:tblDescription", "w:tblPrChange",
    )
    tbl_pr.insert_element_before(
        xml('<w:tblLayout w:type="fixed" @NS@/>'),
        "w:tblCellMar", "w:tblLook", "w:tblCaption", "w:tblDescription", "w:tblPrChange",
    )
    for row in table.rows:
        for idx, cell in enumerate(row.cells):
            cell.width = Mm(widths_mm[idx])
    return table


def repeat_header(row) -> None:
    """w:tblHeader — повтор строки-шапки на каждой странице."""
    row._tr.get_or_add_trPr().insert_element_before(
        xml("<w:tblHeader @NS@/>"), "w:tblCellSpacing", "w:jc", "w:hidden"
    )


def row_loop(table, open_row: int, close_row: int, expr: str) -> None:
    """Обрамить строки данных циклом {%tr%}.

    docxtpl вырезает строку целиком вместе с тегом {%tr ... %}, поэтому
    открывающий и закрывающий теги обязаны лежать в РАЗНЫХ служебных строках
    (иначе выживает только последний тег строки и Jinja ломается).
    """
    for idx, text in ((open_row, "{%%tr for %s %%}" % expr), (close_row, "{%tr endfor %}")):
        p = table.rows[idx].cells[0].paragraphs[0]
        p.style = "TzkTableText"
        p.add_run(text)


def _cell(cell, runs, style="TzkStamp"):
    p = cell.paragraphs[0]
    p.style = style
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for spec in runs:
        if isinstance(spec, str):
            p.add_run(spec)
        else:
            text, fmt = spec
            r = p.add_run(text)
            if isinstance(fmt, dict) and fmt.get("b"):
                r.bold = True
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    return p


# ширины колонок штампов (мм), суммарно 185
FORM3_COLS = [7, 10, 10, 10, 15, 10, 20, 15, 15, 73]
FORM6_COLS = [7, 10, 10, 10, 15, 10, 100, 10, 13]
CHANGE_LABELS = ["Изм.", "Кол.уч.", "Лист", "№ док.", "Подп.", "Дата"]


def stamp_indent(page_w_mm: float, left_margin_tw: int) -> int:
    """Отступ таблицы штампа, чтобы её правый край совпал с рамкой (5 мм от края листа)."""
    stamp_left_mm = page_w_mm - 5 - 185
    return int(round((stamp_left_mm - left_margin_tw / 1440 * 25.4) / 25.4 * 1440))


def _prepare_footer(footer):
    for p in list(footer.paragraphs):
        p._p.getparent().remove(p._p)


def _close_footer(footer):
    footer._element.append(
        xml('<w:p @NS@><w:pPr><w:pStyle w:val="Footer"/></w:pPr></w:p>')
    )


def add_stamp_form3(footer, cipher_tag: str, indent_tw: int) -> None:
    """Форма 3 ГОСТ Р 21.101 — первый лист раздела, одна таблица 185x~39 мм."""
    _prepare_footer(footer)
    t = _fixed_table(footer, 6, FORM3_COLS, indent_tw)
    for row in t.rows:
        row.height = Mm(6.5)
        row.height_rule = WD_ROW_HEIGHT_RULE.EXACTLY

    for i, label in enumerate(CHANGE_LABELS):
        _cell(t.cell(0, i), [(label, {})], style="TzkStampSmall")

    roles = [
        (2, "ГИП", "{{ staff.gip }}"),
        (3, "Разработал", "{{ staff.developer }}"),
        (4, "Проверил", "{{ staff.checker }}"),
        (5, "Н. контр.", "{{ staff.ncontr }}"),
    ]
    for r, role, surname in roles:
        t.cell(r, 0).merge(t.cell(r, 1))
        _cell(t.cell(r, 0), [(role, {})], style="TzkStampSmall")
        t.cell(r, 2).merge(t.cell(r, 3))
        _cell(t.cell(r, 2), [surname], style="TzkStampSmall")

    shifr = t.cell(0, 6).merge(t.cell(1, 9))
    _cell(shifr, [(cipher_tag, {"b": True})], style="TzkStamp")

    section = t.cell(2, 6).merge(t.cell(3, 9))
    _cell(section, ["{{ doc.section_name }}"], style="TzkStamp")

    for col, label in ((6, "Стадия"), (7, "Лист"), (8, "Листов")):
        _cell(t.cell(4, col), [(label, {})], style="TzkStampSmall")
    _cell(t.cell(5, 6), ["{{ doc.stage }}"], style="TzkStampSmall")
    add_field(_cell(t.cell(5, 7), [], style="TzkStampSmall"), " PAGE ")
    add_field(_cell(t.cell(5, 8), [], style="TzkStampSmall"), " NUMPAGES ")

    org = t.cell(4, 9).merge(t.cell(5, 9))
    _cell(org, ["{{ contractor.name_full }}"], style="TzkStampSmall")
    _close_footer(footer)


def add_stamp_form6(footer, cipher_tag: str, indent_tw: int) -> None:
    """Форма 6 ГОСТ Р 21.101 — последующие листы, одна таблица 185x15 мм."""
    _prepare_footer(footer)
    t = _fixed_table(footer, 3, FORM6_COLS, indent_tw)
    for row in t.rows:
        row.height = Mm(5)
        row.height_rule = WD_ROW_HEIGHT_RULE.EXACTLY

    for i, label in enumerate(CHANGE_LABELS):
        _cell(t.cell(0, i), [(label, {})], style="TzkStampSmall")

    shifr = t.cell(0, 6).merge(t.cell(2, 6))
    _cell(shifr, [(cipher_tag, {"b": True})], style="TzkStamp")
    label = t.cell(0, 7).merge(t.cell(2, 7))
    _cell(label, [("Лист", {})], style="TzkStampSmall")
    num = t.cell(0, 8).merge(t.cell(2, 8))
    add_field(_cell(num, [], style="TzkStampSmall"), " PAGE ")
    _close_footer(footer)


def configure_section(
    section,
    *,
    landscape: bool,
    margins: tuple[int, int, int, int],
    title_pg: bool,
    cipher_tag: str | None,
    frame_key: str,
) -> None:
    """Геометрия + колонтитулы (рамка в header, штамп в footer)."""
    if landscape:
        section.orientation = WD_ORIENT.LANDSCAPE
        section.page_width, section.page_height = Mm(297), Mm(210)
    else:
        section.orientation = WD_ORIENT.PORTRAIT
        section.page_width, section.page_height = Mm(210), Mm(297)

    left, right, top, bottom = margins
    section.left_margin = Twips(left)
    section.right_margin = Twips(right)
    section.top_margin = Twips(top)
    section.bottom_margin = Twips(bottom)
    section.header_distance = Twips(283)
    section.footer_distance = Twips(283)
    section.different_first_page_header_footer = title_pg

    page_w = 297 if landscape else 210
    page_h = 210 if landscape else 297

    section.header.is_linked_to_previous = False
    section.footer.is_linked_to_previous = False
    if title_pg:
        section.first_page_header.is_linked_to_previous = False
        section.first_page_footer.is_linked_to_previous = False

    if cipher_tag is None:  # титул — без рамки и штампа
        return

    add_frame(section.header, frame_key, page_w, page_h)
    indent = stamp_indent(page_w, left)
    add_stamp_form6(section.footer, cipher_tag, indent)
    if title_pg:
        add_frame(section.first_page_header, frame_key + "f", page_w, page_h)
        add_stamp_form3(section.first_page_footer, cipher_tag, indent)


# --------------------------------------------------------------------------
# содержимое
# --------------------------------------------------------------------------

BODY = "TzkBody"
CENTER = WD_ALIGN_PARAGRAPH.CENTER
RIGHT = WD_ALIGN_PARAGRAPH.RIGHT


def build_title_page(doc) -> None:
    add_p(doc, style="TzkImage", align=CENTER, runs=[("{{ contractor.name_full }}", {"b": True, "sz": 14})])
    add_p(
        doc,
        style="TzkImage",
        align=CENTER,
        runs=[("{{ contractor.address }}", {"sz": 10})],
    )
    add_p(
        doc,
        style="TzkImage",
        align=CENTER,
        runs=[
            ("ОГРН ", {"sz": 10}),
            ("{{ contractor.ogrn }}", {"sz": 10}),
            (", ИНН ", {"sz": 10}),
            ("{{ contractor.inn }}", {"sz": 10}),
            (", КПП ", {"sz": 10}),
            ("{{ contractor.kpp }}", {"sz": 10}),
        ],
    )
    add_p(doc, style="TzkImage")
    add_p(doc, style="TzkImage", align=RIGHT, runs=[("УТВЕРЖДАЮ", {"b": True})])
    add_p(doc, style="TzkImage", align=RIGHT, runs=["{{ contractor.director.position }}"])
    add_p(doc, style="TzkImage", align=RIGHT, runs=["_______________ ", "{{ contractor.director.fio }}"])
    add_p(doc, style="TzkImage", align=RIGHT, runs=["«___» ______________ ", "{{ doc.year }}", " г."])
    add_p(doc, style="TzkImage", align=RIGHT, runs=[("м.п.", {"sz": 10})])
    add_p(doc, style="TzkImage")
    add_p(doc, style="TzkImage", align=CENTER, runs=[("{{ object.full_name }}", {"b": True, "i": True, "sz": 14})])
    add_p(doc, style="TzkImage")
    add_p(doc, style="TzkImage", align=CENTER, runs=[("ТЕХНИЧЕСКОЕ ЗАКЛЮЧЕНИЕ", {"b": True, "sz": 16})])
    add_p(
        doc,
        style="TzkImage",
        align=CENTER,
        runs=[
            (
                "по результатам визуально-инструментального обследования технического состояния "
                "строительных конструкций",
                {"sz": 14},
            )
        ],
    )
    add_p(doc, style="TzkImage")
    add_p(doc, style="TzkImage", align=CENTER, runs=[("Шифр: ", {"b": True}), ("{{ doc.cipher }}", {"b": True})])
    add_p(doc, style="TzkImage", align=CENTER, runs=["{{ object.photo }}"])
    add_p(doc, style="TzkImage")
    add_p(doc, style="TzkImage", align=CENTER, runs=["{{ doc.city }}", " ", "{{ doc.year }}", " г."])


def build_toc(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Содержание тома"])
    p = add_p(doc, style="TzkBody")
    add_field(p, ' TOC \\o "1-2" \\h \\z \\u ', "Оглавление собирается при обновлении полей (F9).")


def build_appendix_a(doc) -> None:
    add_p(doc, style="TzkAppendix", runs=["Приложение А"])
    add_p(
        doc,
        style="TzkAppendix",
        runs=["Материалы, обосновывающие выбор категории технического состояния конструкций"],
    )
    tag(doc, "{%p for n in appendix_a %}")
    add_p(doc, style="TzkBullet", runs=["{{ n.title }}"])
    tag(doc, "{%p endfor %}")


def build_section_2(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Отчет по результатам обследования технического состояния строительных конструкций"])

    add_p(doc, style="Heading 2", runs=["Введение"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Обследование технического состояния строительных конструкций объекта ",
            "{{ object.full_name }}",
            " выполнено ",
            "{{ contractor.name_full }}",
            " на основании ",
            "{{ survey.basis }}",
            ".",
        ],
    )
    add_p(doc, style=BODY, runs=["Работы выполнены в период ", "{{ survey.period_text }}", "."])
    add_p(doc, style=BODY, runs=["Цель обследования: ", "{{ survey.goal }}", "."])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Работы выполнены членом саморегулируемой организации, свидетельство № ",
            "{{ contractor.sro_cert.number }}",
            " от ",
            "{{ contractor.sro_cert.date }}",
            ".",
        ],
    )
    add_p(doc, style=BODY, runs=["Обследование выполнено в следующей последовательности:"])
    for item in (
        "подготовительные работы: сбор и анализ технической документации, составление программы работ;",
        "предварительное (визуальное) обследование, сплошное визуальное освидетельствование конструкций "
        "с выявлением дефектов и повреждений, фотофиксация;",
        "детальное (инструментальное) обследование с выполнением необходимых измерений и определением "
        "прочностных характеристик материалов;",
        "камеральная обработка результатов, поверочные расчёты, оценка категории технического состояния "
        "и разработка рекомендаций.",
    ):
        add_p(doc, style="TzkBullet", runs=[item])
    add_p(doc, style=BODY, runs=["В состав объектов обследования включены:"])
    tag(doc, "{%p for t in survey.targets %}")
    add_p(doc, style="TzkBullet", runs=["{{ t }}"])
    tag(doc, "{%p endfor %}")

    add_p(doc, style="Heading 2", runs=["Климатические условия района строительства"])
    add_p(doc, style=BODY, runs=["Район строительства: ", "{{ climate.region }}", "."])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Согласно ",
            "{{ climate.sp_ref }}",
            " район по снеговой нагрузке — ",
            "{{ climate.snow_district }}",
            ", расчётное значение веса снегового покрова — ",
            "{{ climate.snow_load }}",
            ".",
        ],
    )
    add_p(
        doc,
        style=BODY,
        runs=[
            "Район по ветровому давлению — ",
            "{{ climate.wind_district }}",
            ", нормативное значение ветрового давления — ",
            "{{ climate.wind_load }}",
            ".",
        ],
    )

    add_p(doc, style="Heading 2", runs=["Описание обследуемого здания"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Обследуемое здание — ",
            "{{ object.type_name }}",
            ", ",
            "{{ building.floors }}",
            "-этажное, ",
            "{{ building.structural_type }}",
            ", ",
            "{{ building.plan_form }}",
            " формы в плане. Размеры здания в осях — ",
            "{{ building.dims_axes }}",
            " м, высота здания — ",
            "{{ building.height }}",
            " м, высота этажа — ",
            "{{ building.floor_height }}",
            " м, строительный объём — ",
            "{{ building.volume }}",
            " м³.",
        ],
    )
    add_p(
        doc,
        style=BODY,
        runs=[
            "Год постройки — ",
            "{{ building.year_built }}",
            ". Тип проекта — ",
            "{{ building.project_type }}",
            ". Наличие подвала — ",
            "{{ building.basement }}",
            ". Сведения о реконструкциях и капитальных ремонтах — ",
            "{{ building.reconstructions }}",
            ".",
        ],
    )
    add_p(
        doc,
        style=BODY,
        runs=[
            "Уровень ответственности — ",
            "{{ building.responsibility }}",
            ", степень огнестойкости — ",
            "{{ building.fire_resistance }}",
            ", класс функциональной пожарной опасности — ",
            "{{ building.fire_class }}",
            ".",
        ],
    )
    # именно materials_blocks, а не materials.items: в Jinja `.items` разрешается
    # в метод словаря, а не в данные
    tag(doc, "{%p for m in materials_blocks %}")
    add_p(doc, style=BODY, runs=[("{{ m.label }}", {"b": True}), " — ", "{{ m.text }}", "."])
    tag(doc, "{%p endfor %}")


CATEGORY_DEFS = [
    (
        "нормативное техническое состояние",
        "категория технического состояния, при которой количественные и качественные значения параметров "
        "всех критериев оценки технического состояния строительных конструкций зданий и сооружений, "
        "включая состояние грунтов основания, соответствуют требованиям нормативных документов;",
    ),
    (
        "работоспособное техническое состояние",
        "категория технического состояния, при которой некоторые из числа оцениваемых контролируемых "
        "параметров не отвечают требованиям нормативных документов, но имеющиеся нарушения требований "
        "в конкретных условиях эксплуатации не приводят к нарушению работоспособности, и необходимая "
        "несущая способность конструкций и грунтов основания с учётом влияния имеющихся дефектов "
        "и повреждений обеспечивается;",
    ),
    (
        "ограниченно-работоспособное техническое состояние",
        "категория технического состояния строительных конструкций или здания и сооружения в целом, "
        "включая состояние грунтов основания, при которой имеются крены, дефекты и повреждения, приведшие "
        "к снижению несущей способности, но отсутствует опасность внезапного разрушения, потери "
        "устойчивости или опрокидывания, и функционирование конструкций и эксплуатация здания или "
        "сооружения возможны либо при контроле (мониторинге) технического состояния, либо при проведении "
        "необходимых мероприятий по восстановлению или усилению конструкций и (или) грунтов основания "
        "и последующем мониторинге технического состояния (при необходимости);",
    ),
    (
        "аварийное техническое состояние",
        "категория технического состояния строительной конструкции или здания и сооружения в целом, "
        "включая состояние грунтов основания, характеризующаяся повреждениями и деформациями, "
        "свидетельствующими об исчерпании несущей способности и опасности обрушения и (или) "
        "характеризующаяся кренами, которые могут вызвать потерю устойчивости объекта.",
    ),
]

MATERIAL_BLOCKS = [
    (
        "methodology.has_concrete",
        "Для бетонных и железобетонных конструкций дополнительно определяются: фактическая прочность бетона "
        "неразрушающим методом ударного импульса, наличие и раскрытие трещин, состояние защитного слоя, "
        "степень коррозии арматуры, прогибы изгибаемых элементов.",
    ),
    (
        "methodology.has_masonry",
        "Для каменных и армокаменных конструкций дополнительно определяются: вид и марка камня и раствора, "
        "качество кладки и перевязки швов, наличие, направление и раскрытие трещин, состояние перемычек, "
        "участков опирания и мест сопряжения стен.",
    ),
    (
        "methodology.has_metal",
        "Для металлических конструкций дополнительно определяются: фактические сечения элементов, состояние "
        "сварных, болтовых и заклёпочных соединений, наличие и глубина коррозии, состояние "
        "антикоррозионной защиты, отклонения от проектного положения.",
    ),
    (
        "methodology.has_timber",
        "Для деревянных конструкций дополнительно определяются: влажность древесины, наличие поражения "
        "гнилью и дереворазрушающими насекомыми, состояние узлов сопряжения и опорных участков, прогибы.",
    ),
]


def build_section_3(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Методика обследования строительных конструкций"])

    add_p(doc, style="Heading 2", runs=["Нормативная база обследования"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Обследование выполнено в соответствии с требованиями ",
            "{{ norms.gost31937 }}",
            " «Здания и сооружения. Правила обследования и мониторинга технического состояния», ",
            "{{ norms.sp13102 }}",
            " «Правила обследования несущих строительных конструкций зданий и сооружений» и "
            "иных нормативных документов, приведённых в разделе «Список использованной литературы».",
        ],
    )

    add_p(doc, style="Heading 2", runs=["Состав и последовательность работ"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Обследование включает подготовительные работы, предварительное (визуальное) обследование "
            "и детальное (инструментальное) обследование с последующей камеральной обработкой результатов, "
            "выполнением поверочных расчётов и оценкой категории технического состояния конструкций.",
        ],
    )

    add_p(doc, style="Heading 2", runs=["Категории технического состояния"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "По результатам обследования строительным конструкциям присваивается одна из категорий "
            "технического состояния, установленных ",
            "{{ norms.gost31937 }}",
            ":",
        ],
    )
    for name, definition in CATEGORY_DEFS:
        add_p(doc, style="TzkBullet", runs=[(name, "Verdict"), " — ", definition])

    add_p(doc, style="Heading 2", runs=["Особенности обследования отдельных видов конструкций"])
    for flag, text in MATERIAL_BLOCKS:
        tag(doc, "{%%p if %s %%}" % flag)
        add_p(doc, style=BODY, runs=[text])
        tag(doc, "{%p endif %}")

    add_p(doc, style="Heading 2", runs=["Виды и причины дефектов и повреждений"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Дефекты и повреждения конструкций классифицируются по происхождению (производственные, "
            "эксплуатационные), по степени опасности и по влиянию на несущую способность. Основными "
            "причинами их возникновения являются длительная эксплуатация без проведения ремонтов, "
            "воздействие атмосферных осадков, нарушение правил технической эксплуатации и некачественное "
            "выполнение строительно-монтажных работ.",
        ],
    )
    tag(doc, "{%p if methodology.has_svo %}")
    add_p(
        doc,
        style=BODY,
        runs=[
            "Отдельную группу составляют повреждения, вызванные динамическим (силовым) воздействием; "
            "такие повреждения рассматриваются как внезапно возникшие и оцениваются с учётом их влияния "
            "на несущую способность конструкций.",
        ],
    )
    tag(doc, "{%p endif %}")


PASSPORT_ROWS: list[tuple[str, str, str]] = [
    ("1", "Адрес объекта", "{{ object.address }}"),
    ("2", "Дата составления паспорта", "{{ building.passport_date }}"),
    ("3", "Организация, составившая паспорт", "{{ contractor.name_full }}"),
    ("4", "Назначение объекта", "{{ object.type_name }}"),
    ("5", "Тип проекта (индивидуальный, типовой, серия)", "{{ building.project_type }}"),
    ("6", "Число этажей", "{{ building.floors }}"),
    ("7", "Собственник объекта", "{{ building.owner.name }}"),
    ("8", "Адрес собственника", "{{ building.owner.address }}"),
    ("9", "Уровень ответственности", "{{ building.responsibility }}"),
    ("10", "Год ввода в эксплуатацию", "{{ building.year_built }}"),
    ("11", "Конструктивный тип объекта", "{{ building.structural_type }}"),
    ("12", "Форма объекта в плане", "{{ building.plan_form }}"),
    ("13", "Схема объекта", "{{ building.scheme }}"),
    ("14", "Год разработки проекта", "{{ building.year_project }}"),
    ("15", "Наличие подвала", "{{ building.basement }}"),
    ("16", "Конфигурация объекта по высоте", "{{ building.height_config }}"),
    ("17", "Сведения о реконструкциях и капитальных ремонтах", "{{ building.reconstructions }}"),
    ("18", "Высота объекта, м", "{{ building.height }}"),
    ("19", "Длина объекта, м", "{{ building.length }}"),
    ("20", "Ширина объекта, м", "{{ building.width }}"),
    ("21", "Строительный объём, м³", "{{ building.volume }}"),
    ("22", "Несущие конструкции", "{{ materials.load_bearing }}"),
    ("23", "Фундаменты", "{{ materials.foundations }}"),
    ("24", "Колонны", "{{ materials.columns }}"),
    ("25", "Ригели", "{{ materials.girders }}"),
    ("26", "Перекрытия", "{{ materials.floors }}"),
    ("27", "Кровля", "{{ materials.roofing }}"),
    ("28", "Несущие конструкции покрытия", "{{ materials.roof_structures }}"),
    ("29", "Стены", "{{ materials.walls }}"),
    ("30", "Перегородки", "{{ materials.partitions }}"),
    ("31", "Полы", "{{ materials.floor_finish }}"),
    ("32", "Лестницы (марши)", "{{ materials.stairs_flights }}"),
    ("33", "Лестницы (площадки)", "{{ materials.stairs_landings }}"),
    ("34", "Инженерное оборудование", ""),
    ("34.1", "Отопление", "{{ eng.heating }}"),
    ("34.2", "Вентиляция", "{{ eng.ventilation }}"),
    ("34.3", "Кондиционирование", "{{ eng.conditioning }}"),
    ("34.4", "Водоснабжение", "{{ eng.water }}"),
    ("34.5", "Канализация", "{{ eng.sewer }}"),
    ("34.6", "Технологические трубопроводы", "{{ eng.tech_pipes }}"),
    ("34.7", "Электроснабжение", "{{ eng.electro }}"),
    ("34.8", "Противопожарная безопасность", "{{ eng.fire }}"),
    ("35", "Категория технического состояния объекта и отдельных типов конструкций", None),
    ("36", "Тип наиболее опасного воздействия", "{{ overall.hazard }}"),
    ("37", "Период основного тона собственных колебаний в продольном направлении, с*", "{{ building.period_long }}"),
    ("38", "Период основного тона собственных колебаний в поперечном направлении, с*", "{{ building.period_cross }}"),
    ("39", "Логарифмический декремент колебаний в продольном направлении*", "{{ building.decrement_long }}"),
    ("40", "Логарифмический декремент колебаний в поперечном направлении*", "{{ building.decrement_cross }}"),
    ("41", "Крен объекта в продольном направлении*", "{{ building.tilt_long }}"),
    ("42", "Крен объекта в поперечном направлении*", "{{ building.tilt_cross }}"),
    ("43", "Фотографии объекта", "См. Приложение В"),
]


def build_section_4(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Паспорт здания"])
    table = _fixed_table(doc, len(PASSPORT_ROWS), [78, 94], 0)
    for idx, (number, label, value) in enumerate(PASSPORT_ROWS):
        left = table.cell(idx, 0)
        p = left.paragraphs[0]
        p.style = "TzkTableText"
        p.add_run("%s %s" % (number, label))
        right = table.cell(idx, 1)
        rp = right.paragraphs[0]
        rp.style = "TzkTableText"
        if value is None:
            rp._p.getparent().remove(rp._p)
            tag(right, "{%p for c in constructions %}", style="TzkTableText")
            add_p(right, style="TzkTableText", runs=["{{ c.title }}", " — ", ("{{ c.category }}", "Verdict")])
            tag(right, "{%p endfor %}", style="TzkTableText")
            tag(right, "{%p for s in systems %}", style="TzkTableText")
            add_p(right, style="TzkTableText", runs=["{{ s.title }}", " — ", ("{{ s.category }}", "Verdict")])
            tag(right, "{%p endfor %}", style="TzkTableText")
            add_p(
                right,
                style="TzkTableText",
                runs=["Категория технического состояния объекта в целом — ", ("{{ overall.category }}", "Verdict")],
            )
        elif value:
            rp.add_run(value)
    add_p(
        doc,
        style="TzkTableText",
        runs=[("* Заполняется для уникальных зданий и сооружений.", {"i": True})],
    )


def verdict_formula(doc, var: str, style=BODY) -> None:
    """Дословный инвариант §3.1 спецификации — вердикт-формула."""
    add_p(
        doc,
        style=style,
        runs=[
            ("{{ %s.title }}" % var, "Verdict"),
            ", в соответствии с положениями ",
            "{{ norms.gost31937 }}",
            " «Здания и сооружения. Правила обследования и мониторинга технического состояния», "
            "находятся в ",
            ("{{ %s.category_prep }}" % var, "Verdict"),
            " техническом состоянии.",
        ],
    )


NOTE_BLOCKS = [
    (
        "clause_5_7_8",
        "В соответствии с п. 5.7.8 ГОСТ 31937-2024 теплотехнические характеристики ограждающих конструкций "
        "оценены расчётным путём; результаты приведены в приложении к настоящему заключению.",
    ),
    (
        "decorative_layers",
        "Несъёмные защитно-декоративные элементы отделки не позволяют выполнить сплошное освидетельствование "
        "поверхности конструкции; оценка выполнена по доступным для осмотра участкам.",
    ),
    (
        "preliminary",
        "Оценка категории технического состояния выполнена предварительно, по результатам визуального "
        "обследования доступных для осмотра участков.",
    ),
]


def build_section_5(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Результаты обследования строительных конструкций"])
    tag(doc, "{%p for c in constructions %}")
    add_p(doc, style="Heading 2", runs=["{{ c.title }}"])

    # 1. описание
    add_p(doc, style=BODY, runs=["{{ c.description }}"])

    # 2. дефекты
    tag(doc, "{%p if c.defects %}")
    add_p(doc, style=BODY, runs=["В результате обследования выявлены следующие дефекты и повреждения:"])
    tag(doc, "{%p for d in c.defects %}")
    add_p(doc, style="TzkBullet", runs=["{{ d.text }}", "{% if d.cause %}", " (причина: ", "{{ d.cause }}", ")", "{% endif %}", ";"])
    tag(doc, "{%p endfor %}")
    tag(doc, "{%p endif %}")

    # 3. перекрёстные ссылки на расчётные приложения
    tag(doc, "{%p if c.cross_refs.strength %}")
    add_p(
        doc,
        style=BODY,
        runs=[
            "Согласно Приложению Д, таблица Д.1, фактическая марка (класс) материала конструкции "
            "соответствует ",
            "{{ c.cross_refs.strength.class_fact }}",
            ".",
        ],
    )
    tag(doc, "{%p endif %}")
    tag(doc, "{%p if c.cross_refs.thermal %}")
    add_p(
        doc,
        style=BODY,
        runs=[
            "Согласно результатам теплотехнического расчёта, приведённого в приложении, сопротивление "
            "теплопередаче ограждающей конструкции ",
            "{{ c.cross_refs.thermal.text }}",
            ".",
        ],
    )
    tag(doc, "{%p endif %}")
    tag(doc, "{%p if c.cross_refs.structural %}")
    add_p(
        doc,
        style=BODY,
        runs=[
            "Согласно результатам поверочного расчёта, приведённого в приложении, несущая способность "
            "конструкции ",
            "{{ c.cross_refs.structural.text }}",
            ".",
        ],
    )
    tag(doc, "{%p endif %}")
    tag(doc, "{%p if c.wear_percent %}")
    add_p(doc, style=BODY, runs=["Физический износ конструкции составляет ", "{{ c.wear_percent }}", " %."])
    tag(doc, "{%p endif %}")

    for key, text in NOTE_BLOCKS:
        tag(doc, "{%%p if '%s' in c.notes %%}" % key)
        add_p(doc, style=BODY, runs=[(text, "Recommendation")])
        tag(doc, "{%p endif %}")

    # 4. вердикт-формула
    verdict_formula(doc, "c")

    # 5. ссылка на фотоматериалы
    add_p(doc, style=BODY, runs=["Фото ", "{{ c.photo_range }}", " представлены в Приложении В."])

    # 6. рекомендация
    add_p(doc, style=BODY, runs=[("{{ c.recommendation }}", "Recommendation")])
    tag(doc, "{%p if c.recommendation_steps %}")
    tag(doc, "{%p for step in c.recommendation_steps %}")
    add_p(doc, style="TzkNumbered", runs=[("{{ step }}", "Recommendation")])
    tag(doc, "{%p endfor %}")
    tag(doc, "{%p endif %}")

    tag(doc, "{%p endfor %}")


def build_section_6(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Системы инженерного обеспечения жилого дома"])
    tag(doc, "{%p for s in systems %}")
    add_p(doc, style="Heading 2", runs=["{{ s.title }}"])
    add_p(doc, style=BODY, runs=["{{ s.narrative }}"])

    tag(doc, "{%p if s.params %}")
    add_p(
        doc,
        style="TzkTableText",
        runs=["Таблица ", "{{ s.table_no }}", " – ", "{{ s.table_title }}"],
        keep_with_next=True,
    )
    table = _fixed_table(doc, 4, [12, 55, 105], 0)
    for idx, label in enumerate(("№ п/п", "Наименование", "Описание")):
        p = table.cell(0, idx).paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    repeat_header(table.rows[0])

    row_loop(table, 1, 3, "pr in s.params")
    row = table.rows[2]
    for idx, content in ((0, "{{ loop.index }}"), (1, "{{ pr.label }}"), (2, "{{ pr.value }}")):
        p = row.cells[idx].paragraphs[0]
        p.style = "TzkTableText"
        p.add_run(content)
    tag(doc, "{%p endif %}")

    tag(doc, "{%p if s.defects %}")
    add_p(doc, style=BODY, runs=["В результате обследования системы выявлены дефекты и повреждения:"])
    tag(doc, "{%p for d in s.defects %}")
    add_p(doc, style="TzkBullet", runs=["{{ d.text }}", ";"])
    tag(doc, "{%p endfor %}")
    tag(doc, "{%p endif %}")

    tag(doc, "{%p if s.wear_percent %}")
    add_p(doc, style=BODY, runs=["Физический износ системы составляет ", "{{ s.wear_percent }}", " %."])
    tag(doc, "{%p endif %}")

    verdict_formula(doc, "s")
    add_p(doc, style=BODY, runs=[("{{ s.recommendations }}", "RecommendationCritical")])
    tag(doc, "{%p endfor %}")


LEGAL_TAIL = [
    "Механическая безопасность объекта при условии выполнения приведённых выше рекомендаций "
    "обеспечивается; признаков, свидетельствующих о возможности внезапного обрушения конструкций, "
    "на момент обследования не выявлено.",
    "Объект является ремонтопригодным. Восстановление эксплуатационных характеристик конструкций "
    "выполняется на основании проектной документации, разработанной специализированной проектной "
    "организацией, с осуществлением авторского надзора.",
    "Состав и периодичность работ по восстановлению и капитальному ремонту принимаются в соответствии "
    "с ВСН 58-88(р) и постановлением Правительства Российской Федерации № 881 от 16.05.2022.",
    "Настоящее техническое заключение является исходным материалом для разработки проектной "
    "документации и не является рабочей документацией на производство работ.",
    "Заключение составлено по результатам обследования доступных для осмотра конструкций; ответственность "
    "за скрытые дефекты и повреждения, не выявленные в ходе обследования, исполнитель не несёт.",
    "Работы выполнены членом саморегулируемой организации в соответствии с требованиями "
    "Градостроительного кодекса Российской Федерации.",
    "Производство работ выполнять по проекту производства работ (ППР) с соблюдением требований "
    "техники безопасности и охраны труда.",
]


def build_section_7(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Заключение и рекомендации по результатам обследования"])
    add_p(doc, style=BODY, runs=[("Заказчик: ", {"b": True}), "{{ customer.name }}", "."])
    add_p(doc, style=BODY, runs=[("Исполнитель: ", {"b": True}), "{{ contractor.name_full }}", "."])
    add_p(doc, style=BODY, runs=[("Объект: ", {"b": True}), "{{ object.full_name }}", "."])
    add_p(doc, style=BODY, runs=[("Время проведения работ: ", {"b": True}), "{{ survey.period_text }}", "."])
    add_p(doc, style=BODY, runs=[("Выводы:", {"b": True})])

    tag(doc, "{%p for c in constructions %}")
    verdict_formula(doc, "c")
    add_p(doc, style=BODY, runs=[("{{ c.recommendation }}", "Recommendation")])
    tag(doc, "{%p endfor %}")

    tag(doc, "{%p for s in systems %}")
    verdict_formula(doc, "s")
    add_p(doc, style=BODY, runs=[("{{ s.recommendations }}", "Recommendation")])
    tag(doc, "{%p endfor %}")

    add_p(
        doc,
        style=BODY,
        runs=[
            (
                "Категория технического состояния объекта в целом, в соответствии с положениями ",
                "KeyConclusion",
            ),
            ("{{ norms.gost31937 }}", "KeyConclusion"),
            (", определена как ", "KeyConclusion"),
            ("{{ overall.category }}", "KeyConclusion"),
            (".", "KeyConclusion"),
        ],
    )
    for text in LEGAL_TAIL:
        add_p(doc, style=BODY, runs=[text])


def build_section_8(doc) -> None:
    add_p(doc, style="Heading 1", runs=["Список использованной литературы"])
    tag(doc, "{%p for l in literature %}")
    add_p(doc, style="TzkNumbered", runs=["{{ l }}"])
    tag(doc, "{%p endfor %}")


def build_appendix_v(doc) -> None:
    add_p(doc, style="TzkCover", runs=["Приложение В"])
    add_p(doc, style="TzkCover", runs=["Фотоматериалы"])
    page_break(doc)
    tag(doc, "{%p for sheet in photo_sheets %}")
    tag(doc, "{%p for p in sheet.photos %}")
    add_p(doc, style="TzkImage", align=CENTER, runs=["{{ p.image }}"])
    add_p(doc, style="TzkCaption", align=CENTER, runs=["Фото № ", "{{ p.id }}", ". ", "{{ p.caption }}"])
    tag(doc, "{%p endfor %}")
    tag(doc, "{%p if not loop.last %}")
    page_break(doc)
    tag(doc, "{%p endif %}")
    tag(doc, "{%p endfor %}")


LEDGER_COLS = [
    ("№ п/п", 10),
    ("Место расположения", 35),
    ("Фотофиксация", 45),
    ("Категория технического состояния", 25),
    ("Дефекты и (или) повреждения", 50),
    ("Причины возникновения", 35),
    ("Рекомендации и мероприятия по устранению", 47),
]


def build_appendix_g(doc) -> None:
    add_p(doc, style="TzkAppendix", runs=["Приложение Г"])
    add_p(doc, style="TzkAppendix", runs=["Ведомость дефектов и повреждений"])
    table = _fixed_table(doc, 4, [w for _, w in LEDGER_COLS], 0)
    for idx, (label, _) in enumerate(LEDGER_COLS):
        p = table.cell(0, idx).paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    repeat_header(table.rows[0])

    row_loop(table, 1, 3, "r in ledger")
    row = table.rows[2]
    p = row.cells[0].paragraphs[0]
    p.style = "TzkTableText"
    p.add_run("{{ loop.index }}")

    p = row.cells[1].paragraphs[0]
    p.style = "TzkTableText"
    p.add_run("{{ r.location }}")
    add_p(row.cells[1], style="TzkTableText", runs=["{{ r.drawing_sheets }}"])

    photo_cell = row.cells[2]
    photo_cell.paragraphs[0].style = "TzkTableText"
    tag(photo_cell, "{%p for img in r.photos %}", style="TzkTableText")
    add_p(photo_cell, style="TzkTableText", align=CENTER, runs=["{{ img }}"])
    tag(photo_cell, "{%p endfor %}", style="TzkTableText")

    p = row.cells[3].paragraphs[0]
    p.style = "TzkTableText"
    p.add_run("{{ r.category }}", style="Verdict")

    p = row.cells[4].paragraphs[0]
    p.style = "TzkTableText"
    p.add_run("{{ r.defects_text }}")

    p = row.cells[5].paragraphs[0]
    p.style = "TzkTableText"
    p.add_run("{{ r.causes_text }}")

    p = row.cells[6].paragraphs[0]
    p.style = "TzkTableText"
    p.add_run("{{ r.actions }}", style="Recommendation")


STRENGTH_COLS = [12, 40, 40, 25, 25, 15, 15]


def build_appendix_d(doc) -> None:
    add_p(doc, style="TzkAppendix", runs=["Приложение Д"])
    add_p(
        doc,
        style="TzkAppendix",
        runs=["Результаты определения прочностных свойств материалов конструкций"],
    )
    add_p(doc, style=BODY, runs=[("Объект контроля: ", {"b": True}), "{{ strength.object }}", "."])
    add_p(doc, style=BODY, runs=[("Нормативные документы: ", {"b": True}), "{{ strength.norms }}", "."])
    add_p(doc, style=BODY, runs=[("Средства измерений: ", {"b": True}), "{{ strength.devices }}", "."])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Определение фактической прочности бетона выполнено неразрушающим методом ударного импульса "
            "измерителем прочности ИПС-МГ4.01. Перед проведением измерений участки поверхности очищались "
            "от отделочных и защитных слоёв. На каждом участке выполнялось не менее 10 единичных измерений, "
            "результат которых усреднялся; единичные значения, отличающиеся от среднего более чем на 10 %, "
            "из расчёта исключались.",
        ],
    )
    add_p(doc, style="TzkTableText", runs=["Таблица Д.1 – Результаты измерений прочности"], keep_with_next=True)

    table = _fixed_table(doc, 5, STRENGTH_COLS, 0)
    heads = [
        "№ п/п",
        "Наименование элемента конструкции",
        "Место расположения участка",
        "Направление удара",
        "Средняя прочность, МПа",
    ]
    for idx, label in enumerate(heads):
        cell = table.cell(0, idx).merge(table.cell(1, idx))
        p = cell.paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    mark = table.cell(0, 5).merge(table.cell(0, 6))
    p = mark.paragraphs[0]
    p.style = "TzkTableHead"
    p.add_run("Марка (класс)")
    for idx, label in ((5, "Фактическая"), (6, "По проекту")):
        p = table.cell(1, idx).paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    for r in (0, 1):
        repeat_header(table.rows[r])

    row_loop(table, 2, 4, "m in strength.rows")
    row = table.rows[3]
    cells_content = [
        "{{ loop.index }}",
        "{{ m.element }}",
        "{{ m.location }}",
        "{{ m.direction }}",
        "{{ m.strength }}",
        "{{ m.mark_fact }}",
        "{{ m.mark_project }}",
    ]
    for idx in range(7):
        p = row.cells[idx].paragraphs[0]
        p.style = "TzkTableText"
        p.add_run(cells_content[idx])

    tag(doc, "{%p for line in strength.summary %}")
    add_p(doc, style=BODY, runs=["{{ line }}"])
    tag(doc, "{%p endfor %}")
    add_p(doc, style=BODY, runs=[("Вывод: ", {"b": True}), "{{ strength.conclusion }}"])


def _loop_table(doc, widths_mm: list[float], heads: list[str], expr: str, cells: list[str]):
    """Шапка статикой + строки данных циклом {%tr%}: шапка, {%tr for%}, данные, {%tr endfor%}."""
    table = _fixed_table(doc, 4, widths_mm, 0)
    for idx, label in enumerate(heads):
        p = table.cell(0, idx).paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    repeat_header(table.rows[0])
    row_loop(table, 1, 3, expr)
    for idx, content in enumerate(cells):
        p = table.rows[2].cells[idx].paragraphs[0]
        p.style = "TzkTableText"
        p.add_run(content)
    return table


def build_appendix_e(doc) -> None:
    add_p(doc, style="TzkAppendix", runs=["Приложение Е"])
    add_p(doc, style="TzkAppendix", runs=["Теплотехнический расчёт ограждающих конструкций"])
    tag(doc, "{%p for v in thermal %}")
    add_p(doc, style=BODY, runs=[("{{ v.title }}", {"b": True})])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Расчёт выполнен в соответствии с требованиями ",
            "{{ v.norms }}",
            ". Исходные данные приняты по результатам обследования и данным климатологии.",
        ],
    )
    add_p(doc, style="TzkTableText", runs=["Исходные данные"], keep_with_next=True)
    _loop_table(
        doc,
        [70, 50, 47],
        ["Параметр", "Значение", "Обоснование"],
        "i in v.inputs",
        ["{{ i.param }}", "{{ i.value }}", "{{ i.source }}"],
    )
    add_p(doc, style="TzkTableText", runs=["Состав ограждающей конструкции"], keep_with_next=True)
    _loop_table(
        doc,
        [12, 80, 25, 25, 25],
        ["№", "Наименование слоя", "δ, м", "ρ, кг/м³", "λ, Вт/(м·°C)"],
        "l in v.layers",
        ["{{ loop.index }}", "{{ l.name }}", "{{ l.delta }}", "{{ l.rho }}", "{{ l.lambda_ }}"],
    )
    add_p(doc, style=BODY, runs=["ГСОП = ", "{{ v.gsop }}", " °C·сут/год."])
    add_p(doc, style=BODY, runs=["Требуемое сопротивление теплопередаче Rо.тр = a·ГСОП + b = ",
                                 "{{ v.r_required }}", " м²·°C/Вт."])
    add_p(doc, style=BODY, runs=["Фактическое сопротивление теплопередаче Rо.ф = ",
                                 "{{ v.r_fact }}", " м²·°C/Вт."])
    add_p(doc, style=BODY, runs=[("Вывод: ", {"b": True}), ("{{ v.verdict }}", "Verdict")])
    tag(doc, "{%p if not loop.last %}")
    page_break(doc)
    tag(doc, "{%p endif %}")
    tag(doc, "{%p endfor %}")


def build_appendix_zh(doc) -> None:
    add_p(doc, style="TzkAppendix", runs=["Приложение Ж"])
    add_p(doc, style="TzkAppendix", runs=["Поверочные расчёты строительных конструкций"])
    tag(doc, "{%p for r in structural %}")
    add_p(doc, style=BODY, runs=[("{{ r.title }}", {"b": True})])
    add_p(doc, style=BODY, runs=["Расчёт выполнен в соответствии с требованиями ", "{{ r.norms }}", "."])
    add_p(doc, style="TzkTableText", runs=["Исходные данные"], keep_with_next=True)
    _loop_table(
        doc,
        [70, 50, 47],
        ["Параметр", "Значение", "Обоснование"],
        "i in r.inputs",
        ["{{ i.param }}", "{{ i.value }}", "{{ i.source }}"],
    )
    add_p(doc, style="TzkTableText", runs=["Сбор нагрузок"], keep_with_next=True)
    loads = _loop_table(
        doc,
        [80, 30, 27, 30],
        ["Вид нагрузки", "Нормативная", "γf", "Расчётная"],
        "q in r.loads",
        ["{{ q.name }}", "{{ q.normative }}", "{{ q.gamma_f }}", "{{ q.design }}"],
    )
    total = loads.add_row()
    for idx, content in ((0, "Итого"), (3, "{{ r.loads_total }}")):
        p = total.cells[idx].paragraphs[0]
        p.style = "TzkTableHead" if idx == 0 else "TzkTableText"
        p.add_run(content)
    tag(doc, "{%p for ch in r.checks %}")
    add_p(doc, style=BODY, runs=["{{ ch.text }}"])
    tag(doc, "{%p endfor %}")
    add_p(doc, style="TzkTableText", runs=["Результаты проверок"], keep_with_next=True)
    _loop_table(
        doc,
        [55, 40, 40, 32],
        ["Параметр (условие)", "Требование", "Фактическое", "Вывод"],
        "res in r.result_table",
        ["{{ res.param }}", "{{ res.requirement }}", "{{ res.value }}", "{{ res.verdict }}"],
    )
    add_p(doc, style=BODY, runs=[("Вывод: ", {"b": True}), ("{{ r.conclusion }}", "Verdict")])
    tag(doc, "{%p if not loop.last %}")
    page_break(doc)
    tag(doc, "{%p endif %}")
    tag(doc, "{%p endfor %}")


WEAR_COLS = [10, 47, 25, 22, 25, 22, 21]


def build_appendix_z(doc) -> None:
    add_p(doc, style="TzkAppendix", runs=["Приложение З"])
    add_p(doc, style="TzkAppendix", runs=["Расчёт физического износа здания"])
    add_p(
        doc,
        style=BODY,
        runs=[
            "Расчёт физического износа выполнен по методике ВСН 53-86(р) «Правила оценки физического "
            "износа жилых зданий». Номенклатура конструктивных элементов и их удельные веса приняты "
            "по таблицам ВСН 53-86(р).",
        ],
    )
    add_p(doc, style="TzkTableText", runs=["Таблица З.1 – Расчёт физического износа"], keep_with_next=True)

    table = _fixed_table(doc, 5, WEAR_COLS, 0)
    for idx, label in ((0, "№ п/п"), (1, "Наименование элемента")):
        cell = table.cell(0, idx).merge(table.cell(1, idx))
        p = cell.paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    span = table.cell(0, 2).merge(table.cell(0, 4))
    p = span.paragraphs[0]
    p.style = "TzkTableHead"
    p.add_run("Удельный вес, %")
    for idx, label in ((2, "укрупнённого элемента"), (3, "элемента"), (4, "расчётный")):
        p = table.cell(1, idx).paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    for idx, label in ((5, "Износ по оценке, %"), (6, "Средневзвешенный износ, %")):
        cell = table.cell(0, idx).merge(table.cell(1, idx))
        p = cell.paragraphs[0]
        p.style = "TzkTableHead"
        p.add_run(label)
    for r in (0, 1):
        repeat_header(table.rows[r])

    row_loop(table, 2, 4, "w in wear.rows")
    row = table.rows[3]
    for idx, content in (
        (0, "{{ loop.index }}"),
        (1, "{{ w.name }}"),
        (2, "{{ w.weight_group }}"),
        (3, "{{ w.weight_element }}"),
        (4, "{{ w.weight_calc }}"),
        (5, "{{ w.wear_pct }}"),
        (6, "{{ w.wear_weighted }}"),
    ):
        p = row.cells[idx].paragraphs[0]
        p.style = "TzkTableText"
        p.add_run(content)

    add_p(
        doc,
        style=BODY,
        runs=[
            ("Физический износ здания в целом составляет ", {"b": True}),
            ("{{ wear.total }}", "Verdict"),
            (" %.", {"b": True}),
        ],
    )
    add_p(doc, style=BODY, runs=[("Вывод: ", {"b": True}), "{{ wear.conclusion }}"])


def build_scan_appendices(doc) -> None:
    """Приложения-сканы (Б, К, Л): шмуцтитул + лист-скан на каждое изображение.

    Секция портретная и одна на все приложения-сканы: разрыв секции внутри
    цикла docxtpl расставить не может, поэтому альбомный чертёж печатается
    на портретном листе, вписанным в рамку (ширину задаёт маппер).
    """
    tag(doc, "{%p for a in scans %}")
    add_p(doc, style="TzkCover", runs=["Приложение ", "{{ a.letter }}"])
    add_p(doc, style="TzkCover", runs=["{{ a.title }}"])
    page_break(doc)
    tag(doc, "{%p for img in a.images %}")
    add_p(doc, style="TzkImage", align=CENTER, runs=["{{ img.image }}"])
    tag(doc, "{%p if img.caption %}")
    add_p(doc, style="TzkCaption", align=CENTER, runs=["{{ img.caption }}"])
    tag(doc, "{%p endif %}")
    tag(doc, "{%p if not loop.last %}")
    page_break(doc)
    tag(doc, "{%p endif %}")
    tag(doc, "{%p endfor %}")
    tag(doc, "{%p if not loop.last %}")
    page_break(doc)
    tag(doc, "{%p endif %}")
    tag(doc, "{%p endfor %}")


# --------------------------------------------------------------------------
# сборка
# --------------------------------------------------------------------------

# python-docx проставляет в zip время сохранения, из-за чего две сборки
# одинакового содержимого дают разные байты. Метка фиксируется, и пересборка
# шаблона воспроизводима побайтово.
ZIP_TIMESTAMP = (1980, 1, 1, 0, 0, 0)


def freeze_zip_timestamps(path: Path) -> None:
    import zipfile

    with zipfile.ZipFile(path) as source:
        items = [(info, source.read(info.filename)) for info in source.infolist()]

    with zipfile.ZipFile(path, "w") as target:
        for info, data in items:
            frozen = zipfile.ZipInfo(info.filename, ZIP_TIMESTAMP)
            frozen.compress_type = info.compress_type
            frozen.external_attr = info.external_attr
            target.writestr(frozen, data)


def build(out_path: Path) -> Path:
    doc = Document()
    for p in list(doc.paragraphs):
        p._p.getparent().remove(p._p)

    build_styles(doc)
    build_numbering(doc)
    # пересчёт TOC/PAGE/NUMPAGES при открытии (и при прогоне через LibreOffice)
    doc.settings.element.insert_element_before(
        xml('<w:updateFields w:val="true" @NS@/>'),
        "w:hdrShapeDefaults", "w:footnotePr", "w:endnotePr", "w:compat", "w:docVars", "w:rsids",
    )

    # 1. титул
    configure_section(
        doc.sections[0],
        landscape=False,
        margins=(1134, 282, 568, 1135),
        title_pg=False,
        cipher_tag=None,
        frame_key="s1",
    )
    build_title_page(doc)

    # 2. содержание
    configure_section(
        doc.add_section(WD_SECTION.NEW_PAGE),
        landscape=False,
        margins=(1276, 707, 822, 2552),
        title_pg=True,
        cipher_tag="{{ doc.cipher }}",
        frame_key="s2",
    )
    build_toc(doc)

    # 3. приложение А (шифр -СП по канону образцов)
    configure_section(
        doc.add_section(WD_SECTION.NEW_PAGE),
        landscape=False,
        margins=(1418, 567, 709, 2126),
        title_pg=True,
        cipher_tag="{{ doc.cipher_sp }}",
        frame_key="s3",
    )
    build_appendix_a(doc)

    # 4. основной отчёт (разделы 2–8 + приложение В)
    configure_section(
        doc.add_section(WD_SECTION.NEW_PAGE),
        landscape=False,
        margins=(1560, 567, 709, 2126),
        title_pg=True,
        cipher_tag="{{ doc.cipher }}",
        frame_key="s4",
    )
    build_section_2(doc)
    build_section_3(doc)
    build_section_4(doc)
    build_section_5(doc)
    build_section_6(doc)
    build_section_7(doc)
    build_section_8(doc)
    build_appendix_v(doc)

    # 5. приложение Г — альбомная секция
    configure_section(
        doc.add_section(WD_SECTION.NEW_PAGE),
        landscape=True,
        margins=(2126, 709, 851, 1134),
        title_pg=True,
        cipher_tag="{{ doc.cipher }}",
        frame_key="s5",
    )
    build_appendix_g(doc)

    # 6. расчётные приложения и сканы
    configure_section(
        doc.add_section(WD_SECTION.NEW_PAGE),
        landscape=False,
        margins=(1560, 567, 709, 2126),
        title_pg=True,
        cipher_tag="{{ doc.cipher }}",
        frame_key="s6",
    )
    build_appendix_d(doc)
    page_break(doc)
    build_appendix_e(doc)
    page_break(doc)
    build_appendix_zh(doc)
    page_break(doc)
    build_appendix_z(doc)
    page_break(doc)
    build_scan_appendices(doc)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))
    freeze_zip_timestamps(out_path)
    return out_path


def check_tags_in_single_run(path: Path) -> list[str]:
    """Каждый Jinja-тег обязан целиком лежать в одном run — иначе docxtpl его не увидит."""
    import re
    import zipfile

    problems: list[str] = []
    has_tag = re.compile(r"\{[{%]|[}%]\}")
    run_re = re.compile(r"<w:r\b.*?</w:r>", re.S)
    text_re = re.compile(r"<w:t(?: [^>]*)?>(.*?)</w:t>", re.S)

    with zipfile.ZipFile(path) as z:
        parts = [n for n in z.namelist() if n.startswith("word/") and n.endswith(".xml")]
        for name in parts:
            data = z.read(name).decode("utf-8")
            for run in run_re.findall(data):
                text = "".join(text_re.findall(run))
                if not has_tag.search(text):
                    continue
                opens = text.count("{{") + text.count("{%")
                closes = text.count("}}") + text.count("%}")
                if opens != closes:
                    problems.append("%s: разорванный тег в run: %r" % (name, text[:120]))
    return problems


def check_template_structure(path: Path) -> list[str]:
    """Структура Jinja и дисциплина {%tr%}.

    docxtpl вырезает строку таблицы целиком вместе с тегом {%tr ... %}, поэтому
    два таких тега в одной строке = потеря открывающего тега и сломанный Jinja.
    Здесь же — баланс for/if по всем частям документа.
    """
    import re
    import zipfile

    problems: list[str] = []
    tag_re = re.compile(r"\{%[^%]*%\}|\{\{[^}]*\}\}")
    row_re = re.compile(r"<w:tr\b(?:(?!<w:tr\b).)*?</w:tr>", re.S)

    with zipfile.ZipFile(path) as z:
        parts = [n for n in z.namelist() if n.startswith("word/") and n.endswith(".xml")]
        for name in sorted(parts):
            data = z.read(name).decode("utf-8")
            for row in row_re.findall(data):
                if len(re.findall(r"\{%tr ", row)) > 1:
                    problems.append("%s: два тега {%%tr%%} в одной строке таблицы" % name)

            stack: list[str] = []
            for raw in tag_re.findall(data):
                inner = raw.strip("{}%").strip()
                inner = re.sub(r"^(tr|tc|p|r)\s+", "", inner)
                keyword = inner.split(" ")[0] if inner else ""
                if keyword in ("for", "if"):
                    stack.append(keyword)
                elif keyword in ("endfor", "endif"):
                    if not stack or "end" + stack.pop() != keyword:
                        problems.append("%s: несогласованный %s" % (name, keyword))
                elif keyword in ("else", "elif") and (not stack or stack[-1] != "if"):
                    problems.append("%s: %s вне if" % (name, keyword))
            if stack:
                problems.append("%s: незакрытые блоки %s" % (name, stack))
    return problems


def main() -> None:
    parser = argparse.ArgumentParser(description="Сборка DOCX-шаблона ТЗК v%s" % TEMPLATE_VERSION)
    parser.add_argument(
        "--out",
        default=str(Path(__file__).with_name("tzk") / "main.docx"),
        help="путь к собираемому шаблону",
    )
    args = parser.parse_args()

    out = build(Path(args.out))
    problems = check_tags_in_single_run(out) + check_template_structure(out)
    print("шаблон ТЗК v%s собран: %s (%d байт)" % (TEMPLATE_VERSION, out, out.stat().st_size))
    if problems:
        print("ОШИБКИ ШАБЛОНА (%d):" % len(problems))
        for item in problems:
            print("  -", item)
        raise SystemExit(1)
    print("проверка шаблона: теги целы (один run), блоки Jinja сбалансированы, {%tr%} по одному на строку")


if __name__ == "__main__":
    main()
