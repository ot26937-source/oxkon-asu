// Type Imports
import type { Provenance, ProvenanceEntry } from '@/types/apps/tzkTypes'

/**
 * Пути значений датасета: точки, элементы массивов — с индексом (constructions[0].defects[1].text).
 * В таком же виде их пишет provenance бэкенда, поэтому происхождение ищется по тем же строкам.
 */
type Segment = { key: string; index?: number }

function parse(path: string): Segment[] {
  return path.split('.').map(part => {
    const match = /^(.+)\[(\d+)\]$/.exec(part)

    return match ? { key: match[1], index: Number(match[2]) } : { key: part }
  })
}

const step = (source: unknown, segment: Segment): unknown => {
  const value = (source as Record<string, unknown>)?.[segment.key]

  return segment.index === undefined ? value : (value as unknown[])?.[segment.index]
}

export function getAtPath(source: unknown, path: string): unknown {
  return parse(path).reduce<unknown>(
    (current, segment) => (current == null ? undefined : step(current, segment)),
    source
  )
}

/** Записывает значение по пути, создавая недостающие объекты; undefined удаляет ключ. */
export function setAtPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments = parse(path)
  const last = segments.pop() as Segment

  let current: Record<string, unknown> = target

  for (const segment of segments) {
    if (current[segment.key] === undefined) {
      current[segment.key] = segment.index === undefined ? {} : []
    }

    const next = segment.index === undefined ? current[segment.key] : (current[segment.key] as unknown[])[segment.index]

    current = next as Record<string, unknown>
  }

  if (last.index !== undefined) {
    ;(current[last.key] as unknown[])[last.index] = value
  } else if (value === undefined) {
    delete current[last.key]
  } else {
    current[last.key] = value
  }
}

/**
 * Происхождение значения: точная запись либо ближайшая запись предка — бэкенд держит
 * запись на предке ровно тогда, когда она описывает всё поддерево целиком.
 */
export function resolveProvenance(
  provenance: Provenance,
  path: string
): { entry: ProvenanceEntry; path: string } | null {
  let current = path

  while (current) {
    const entry = provenance[current]

    if (entry) {
      return { entry, path: current }
    }

    const cut = Math.max(current.lastIndexOf('.'), current.lastIndexOf('['))

    if (cut <= 0) {
      return null
    }

    current = current.slice(0, cut)
  }

  return null
}

/** Массив, внутрь которого ведёт путь: merge patch адресует массив только целиком. */
export function arrayBoundary(path: string): string | null {
  const segments = parse(path)
  const boundary: string[] = []

  for (const segment of segments) {
    boundary.push(segment.key)

    if (segment.index !== undefined) {
      return boundary.join('.')
    }
  }

  return null
}

/**
 * JSON merge patch из накопленных правок. Скаляры пишутся по своим путям (null удаляет ключ),
 * а правка внутри массива уносит массив целиком: адресовать его элемент форматом нельзя.
 */
export function buildPatch(data: Record<string, unknown>, edits: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  const arrays = new Map<string, unknown[]>()

  for (const [path, value] of Object.entries(edits)) {
    const boundary = arrayBoundary(path)

    if (!boundary) {
      setAtPath(patch, path, value)
      continue
    }

    if (!arrays.has(boundary)) {
      arrays.set(boundary, structuredClone((getAtPath(data, boundary) as unknown[]) ?? []))
    }

    // Внутри массива удаления нет: он уходит целиком, ключ просто не попадает в копию.
    setAtPath({ root: arrays.get(boundary) as unknown[] }, `root${path.slice(boundary.length)}`, value ?? undefined)
  }

  for (const [boundary, value] of arrays) {
    setAtPath(patch, boundary, value)
  }

  return patch
}

/** doc-render отдаёт пути отчёта с точками (constructions.0.category) — приводим к виду формы. */
export function normalizeReportPath(path: string): string {
  return path.replace(/\.(\d+)(?=\.|$)/g, '[$1]')
}

export function formatValue(value: unknown): string {
  if (value === undefined) return 'не задано'
  if (value === null) return 'удалить значение'
  if (typeof value === 'boolean') return value ? 'да' : 'нет'
  if (Array.isArray(value) || typeof value === 'object') return JSON.stringify(value)

  return String(value)
}
