import { isPlainObject } from '../../common/json-merge-patch'
import { getAtPath } from '../dataset/data-path'
import type { NormDto } from '../dataset/dto/norm.dto'
import { CONSTRUCTIONS_BY_FACT_PATH, FACT_LABELS, ownFactPath } from './drafting.constants'
import type { SectionField } from './drafting.constants'

/** Служебные данные одного вызова section-writer: ровно то, из чего разрешено писать текст. */
export interface SectionInput {
  kind: SectionField
  object_type?: string
  element: {
    title: string
    load_bearing?: boolean
    /** Только для описания: записи паспорта об устройстве конструкции. */
    facts?: Array<{ label: string; value: string }>
    /** Только для рекомендации: дефекты, которые она должна устранить. */
    defects?: string[]
  }
  norms: NormDto[]
}

export type SectionInputResult =
  | { input: SectionInput; sharedDropped?: string[] }
  | { refusal: string }

/**
 * Данные одной карточки конструкции для промпта. Источники строго разделены:
 * описание пишется по записям паспорта, рекомендация — по дефектам. Нечем писать —
 * возвращается отказ, и вызов LLM не делается вовсе: сочинять текст не из чего.
 */
export function buildSectionInput(
  dataset: Record<string, unknown>,
  construction: Record<string, unknown>,
  kind: SectionField,
  norms: NormDto[]
): SectionInputResult {
  const title = typeof construction.title === 'string' ? construction.title : null

  if (!title) {
    return { refusal: 'у конструкции нет названия' }
  }

  const objectType = getAtPath(dataset, 'object.type_name')
  const element: SectionInput['element'] = { title }
  let sharedDropped: string[] = []

  if (kind === 'recommendation') {
    const defects = defectTexts(construction)

    if (defects.length === 0) {
      return { refusal: 'дефекты не выявлены: устранять нечего' }
    }

    element.defects = defects
  } else {
    const facts = constructionFacts(dataset, construction, title)

    if ('refusal' in facts) {
      return facts
    }

    element.facts = facts.facts
    sharedDropped = facts.sharedDropped ?? []

    if (typeof construction.load_bearing === 'boolean') {
      element.load_bearing = construction.load_bearing
    }
  }

  return {
    input: {
      kind,
      ...(typeof objectType === 'string' ? { object_type: objectType } : {}),
      element,
      norms
    },
    ...(sharedDropped.length > 0 ? { sharedDropped } : {})
  }
}

function defectTexts(construction: Record<string, unknown>): string[] {
  const defects = Array.isArray(construction.defects) ? construction.defects : []

  return defects
    .filter(isPlainObject)
    .map(defect => defect.text)
    .filter((text): text is string => typeof text === 'string' && text.length > 0)
}

/**
 * Записи об устройстве именно этой конструкции. Строка паспорта, которую в этом датасете
 * заполняют несколько конструкций (одна строка «Стены» — и наружные, и внутренние), источником
 * не служит: разделить её текст на части по конструкциям может только человек, а код, отдающий
 * её каждой из них, писал двум конструкциям одно и то же описание. Часть, относящуюся к
 * конструкции, инженер вносит своей записью `materials.{key}` — она важнее общей строки.
 */
function constructionFacts(
  dataset: Record<string, unknown>,
  construction: Record<string, unknown>,
  title: string
): { facts: Array<{ label: string; value: string }>; sharedDropped?: string[] } | { refusal: string } {
  const key = String(construction.key)
  const own = stringOrNull(getAtPath(dataset, ownFactPath(key)))

  if (own) {
    return { facts: [{ label: title, value: own }] }
  }

  const facts: Array<{ label: string; value: string }> = []
  const shared: string[] = []

  for (const [path, keys] of Object.entries(CONSTRUCTIONS_BY_FACT_PATH)) {
    const value = keys.includes(key) ? stringOrNull(getAtPath(dataset, path)) : null

    if (!value) {
      continue
    }

    const claimants = keys.filter(other => other === key || datasetHasConstruction(dataset, other))

    if (claimants.length > 1) {
      shared.push(`«${FACT_LABELS[path] ?? path}»`)

      continue
    }

    facts.push({ label: FACT_LABELS[path] ?? path, value })
  }

  if (facts.length > 0) {
    // Общие строки отброшены, чтобы не тащить в описание соседнюю конструкцию, но
    // умолчать о них нельзя: раздел выйдет неполным, а инженер об этом не узнает.
    return shared.length > 0 ? { facts, sharedDropped: shared } : { facts }
  }

  if (shared.length > 0) {
    return {
      refusal:
        `строка паспорта ${shared.join(', ')} описывает несколько конструкций сразу: ` +
        `часть, относящуюся к этой конструкции, внесите в ${ownFactPath(key)}`
    }
  }

  return { refusal: 'нет проверенных сведений об устройстве конструкции' }
}

/** Конструкция есть в датасете: значит, общая строка паспорта описывает и её тоже. */
function datasetHasConstruction(dataset: Record<string, unknown>, key: string): boolean {
  const constructions = Array.isArray(dataset.constructions) ? dataset.constructions : []

  return constructions.filter(isPlainObject).some(construction => construction.key === key)
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}
