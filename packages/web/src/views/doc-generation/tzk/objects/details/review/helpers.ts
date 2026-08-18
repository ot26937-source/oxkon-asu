// Type Imports
import type { ExtractionResult, Finding, MediaAsset } from '@/types/apps/tzkTypes'

// Component Imports
import { passportFieldLabels } from '../../../shared/labels'

/** Строка паспорта и факт из текста: величина с основанием, по которому инженер её сверяет. */
export type PassportField = {
  value: string | number | boolean | Record<string, number> | null
  confidence: number

  /** Номер страницы паспорта; у фактов из текста страницы нет. */
  page?: number | null
  quote: string | null
}

export type DefectItem = {
  text: string
  cause_hypothesis?: string | null
  severity_hint: string
  confidence: number
}

export type DefectPayload = {
  element_key: string | null
  caption: string
  not_visible: boolean
  defects: DefectItem[]
}

export type ClassificationPayload = {
  type: string
  element_key: string | null
  quality: string
  reason: string
}

/** Черновик текста раздела: отказ модели писать текст записью не сохраняется, поэтому только текст. */
export type SectionDraftPayload = {
  key?: string
  field?: string
  text: string | null
}

/**
 * Что инженеру предстоит проверить. От типа записи отличается одним: факты из текстового
 * документа лежат тем же типом, что и строки паспорта (так их читает сборка датасета),
 * а работа с ними другая — сверять не со снимком страницы, а с цитатой из текста.
 */
export type ReviewCategory =
  | 'media_classification'
  | 'defect_extraction'
  | 'passport_extraction'
  | 'text_facts'
  | 'section_draft'

export const reviewCategoryLabels: Record<ReviewCategory, string> = {
  media_classification: 'Классификация фото',
  defect_extraction: 'Дефекты',
  passport_extraction: 'Паспорт',
  text_facts: 'Факты из текста',
  section_draft: 'Черновик раздела'
}

export function reviewCategory(extraction: ExtractionResult, asset?: MediaAsset): ReviewCategory {
  return extraction.type === 'passport_extraction' && asset?.kind === 'document' ? 'text_facts' : extraction.type
}

/** Запись очереди: извлечение вместе с файлом-источником и разобранной категорией. */
export type ReviewRow = {
  extraction: ExtractionResult
  asset?: MediaAsset
  category: ReviewCategory
}

/** Данные, которые пойдут в датасет: правка инженера важнее исходного ответа модели. */
export function effectivePayload(extraction: ExtractionResult): Record<string, unknown> {
  return extraction.reviewedPayload ?? extraction.payload
}

/** Замечания, которые ещё описывают текущий payload: устаревшие ничего не блокируют. */
export function activeFindings(extraction: ExtractionResult): Finding[] {
  return (extraction.findings ?? []).filter(finding => !finding.obsoletedAt)
}

/** Замечание уровня «ошибка» закрывает приём в один клик: нужна правка или отклонение. */
export function isAcceptBlocked(extraction: ExtractionResult): boolean {
  return activeFindings(extraction).some(finding => finding.severity === 'error')
}

export function formatTimecode(ms: number): string {
  const total = Math.round(ms / 1000)

  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** Откуда запись: файл со страницей или таймкодом кадра, у черновика раздела — его предмет. */
export function sourceLabel(extraction: ExtractionResult, asset?: MediaAsset): string {
  if (!asset) {
    return extraction.subjectKey ?? 'Без файла-источника'
  }

  if (asset.pageNumber != null) {
    return `${asset.originalName}, стр. ${asset.pageNumber}`
  }

  if (asset.timecodeMs != null) {
    return `${asset.originalName}, кадр ${formatTimecode(asset.timecodeMs)}`
  }

  return asset.originalName
}

export function formatConfidence(confidence: number | null): string {
  return confidence == null ? '—' : `${Math.round(confidence * 100)}%`
}

export function isPassportField(value: unknown): value is PassportField {
  return typeof value === 'object' && value !== null && 'value' in value && 'confidence' in value
}

const PASSPORT_ROW_ORDER = Object.keys(passportFieldLabels)

/** Поля паспорта в порядке строк паспорта: так их читают на самой странице. */
export function passportFields(payload: Record<string, unknown>): Array<[string, PassportField]> {
  return Object.entries(payload)
    .filter((entry): entry is [string, PassportField] => isPassportField(entry[1]))
    .sort(([a], [b]) => {
      const left = PASSPORT_ROW_ORDER.indexOf(a)
      const right = PASSPORT_ROW_ORDER.indexOf(b)

      return (left < 0 ? PASSPORT_ROW_ORDER.length : left) - (right < 0 ? PASSPORT_ROW_ORDER.length : right)
    })
}

export function formatValue(value: PassportField['value']): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет'

  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => `${key}: ${item}`)
      .join(', ')
  }

  return String(value)
}

export type ConflictVariant = { value: string; evidence: string }

/**
 * Расхождение источников приходит одной строкой замечания: «значение» (основание) и «значение»
 * (основание). Разбор нужен, чтобы прочтения были видны по отдельности — выбирать между ними
 * инженеру. Формат может измениться, поэтому при неудаче разбора текст замечания показывается
 * как есть (см. FindingsList).
 */
export function parseConflict(issue: string): { intro: string; variants: ConflictVariant[] } | null {
  const parts = issue.split('«')

  if (parts.length < 3) {
    return null
  }

  const variants: ConflictVariant[] = []

  for (const part of parts.slice(1)) {
    const end = part.indexOf('»')

    if (end < 0) {
      return null
    }

    const raw = part.slice(0, end)

    // Основание идёт в скобках сразу за значением; в самой цитате скобки встречаются,
    // поэтому конец — последняя закрывающая, а не первая.
    const tail = part.slice(end + 1).trim()
    const close = tail.lastIndexOf(')')
    const evidence = tail.startsWith('(') && close > 0 ? tail.slice(1, close).trim() : tail

    variants.push({ value: unquote(raw), evidence })
  }

  return { intro: parts[0].trim(), variants }
}

/** Значения в замечании записаны как JSON, но полагаться на это нельзя. */
function unquote(raw: string): string {
  try {
    return formatValue(JSON.parse(raw) as PassportField['value'])
  } catch {
    return raw
  }
}
