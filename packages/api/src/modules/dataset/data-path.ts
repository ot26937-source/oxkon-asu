import { isPlainObject } from '../../common/json-merge-patch'

/**
 * Пути значений датасета. Адресуются только точечные пути (object.address): именно такие
 * приходят и от passport-extractor, и из merge patch — элемент массива в merge patch
 * адресовать нельзя. Индексные пути (constructions[0].defects) существуют только как ключи
 * provenance и сюда не попадают.
 */
export function getAtPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => (isPlainObject(current) ? current[key] : undefined), source)
}

export function setAtPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.')
  const last = keys.pop() as string

  let current = target

  for (const key of keys) {
    if (!isPlainObject(current[key])) {
      current[key] = {}
    }

    current = current[key] as Record<string, unknown>
  }

  current[last] = value
}

/** Путь лежит внутри поддерева ancestor (сам ancestor не считается потомком). */
export function isDescendantPath(path: string, ancestor: string): boolean {
  return path.startsWith(`${ancestor}.`) || path.startsWith(`${ancestor}[`)
}
