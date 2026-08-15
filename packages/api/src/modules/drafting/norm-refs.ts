/**
 * Обозначение нормативного документа в тексте: ГОСТ 31937-2024, ГОСТ Р 21.101-2020,
 * СП 20.13330.2016, СНиП II-3-79, ВСН 53-86(р). Требуется цифра или римская цифра
 * после названия: слово «СП» без номера ссылкой не является.
 */
const NORM_MENTION = /(?:ГОСТ(?:\s+Р)?|СП|СНиП|СНИП|ВСН|СТО|ТСН)\s*[\dIVX][^\s,;:!?»"']*/g

/** Пробелы значения не имеют: «СП13-102-2003» и «СП 13-102-2003» — одна и та же ссылка. */
function normalize(designation: string): string {
  return designation.replace(/\s+/g, '').toLowerCase()
}

function trimTail(mention: string): string {
  return mention.replace(/[.,;:]+$/, '')
}

/**
 * Обозначения нормативных документов, которых нет в переданном справочнике.
 * Справочник НД живёт в doc-render (NORM_REGISTRY) и в API не дублируется, поэтому
 * проверка принимает список обозначений, а не знает его сама.
 */
export function findForeignNormRefs(text: string, allowed: string[]): string[] {
  const known = new Set(allowed.map(normalize))
  const foreign = new Map<string, string>()

  for (const match of text.matchAll(NORM_MENTION)) {
    const mention = trimTail(match[0])

    if (!known.has(normalize(mention))) {
      foreign.set(normalize(mention), mention)
    }
  }

  return [...foreign.values()]
}
