/**
 * JSON Merge Patch (RFC 7386): объект сливается по ключам, null удаляет ключ,
 * скаляр и массив заменяют значение целиком. Массивы адресовать по элементам нельзя —
 * это осознанное свойство формата: правка массива = замена массива.
 */
export function applyMergePatch(target: unknown, patch: unknown): unknown {
  if (!isPlainObject(patch)) {
    return structuredClone(patch)
  }

  const result: Record<string, unknown> = isPlainObject(target) ? { ...target } : {}

  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete result[key]
    } else {
      result[key] = applyMergePatch(result[key], value)
    }
  }

  return result
}

/** Пути, которых касается патч: assigned — записанные значения, removed — удалённые ключи. */
export function mergePatchPaths(patch: unknown, prefix = ''): { assigned: string[]; removed: string[] } {
  const assigned: string[] = []
  const removed: string[] = []

  if (!isPlainObject(patch)) {
    return prefix ? { assigned: [prefix], removed } : { assigned, removed }
  }

  for (const [key, value] of Object.entries(patch)) {
    const path = prefix ? `${prefix}.${key}` : key

    if (value === null) {
      removed.push(path)
    } else if (isPlainObject(value) && Object.keys(value).length > 0) {
      const nested = mergePatchPaths(value, path)

      assigned.push(...nested.assigned)
      removed.push(...nested.removed)
    } else {
      assigned.push(path)
    }
  }

  return { assigned, removed }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
