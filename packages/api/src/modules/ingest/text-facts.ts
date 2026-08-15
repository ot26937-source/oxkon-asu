import type { CriticFinding, TextExtraction, TextFact, TextFactConflict } from './schemas/llm-output.schemas'

/**
 * Размер куска текста, уезжающего в модель за один запрос. Реальное ТЗК заказчика —
 * около 100 000 знаков: целиком в контекст оно не входит, поэтому документ читается
 * кусками по границам абзацев, а результаты сливаются.
 */
export const CHUNK_CHARS = 12000

export interface MergedFacts {
  facts: Record<string, TextFact>
  conflicts: TextFactConflict[]
}

/** Куски по границам строк: абзац не разрывается посередине, иначе рвутся и цитаты. */
export function splitIntoChunks(text: string, maxChars = CHUNK_CHARS): string[] {
  const chunks: string[] = []
  let current: string[] = []
  let length = 0

  for (const line of text.split('\n')) {
    if (length > 0 && length + line.length + 1 > maxChars) {
      chunks.push(current.join('\n'))
      current = []
      length = 0
    }

    current.push(line)
    length += line.length + 1
  }

  if (current.length > 0) {
    chunks.push(current.join('\n'))
  }

  return chunks.filter(chunk => chunk.trim() !== '')
}

/**
 * Слияние ответов по кускам документа. Первое прочтение пути выигрывает, но если другой
 * кусок даёт по тому же пути иное значение — это противоречие в самом документе: путь
 * убирается из фактов и уходит в conflicts обоими вариантами. Так расхождение попадает
 * к инженеру, а не молча выбирается кодом за него.
 */
export function mergeChunkResults(results: TextExtraction[]): MergedFacts {
  const facts: Record<string, TextFact> = {}
  const conflicts: TextFactConflict[] = []

  for (const result of results) {
    for (const conflict of result.conflicts) {
      addConflict(conflicts, conflict.path, conflict.variants)
      delete facts[conflict.path]
    }

    for (const [path, fact] of Object.entries(result.facts)) {
      if (fact.value === null) {
        continue
      }

      // Путь уже спорный: третье прочтение дописывается к тем же вариантам, а не теряется.
      if (conflicts.some(conflict => conflict.path === path)) {
        addConflict(conflicts, path, [{ value: fact.value, quote: fact.quote ?? '' }])

        continue
      }

      const known = facts[path]

      if (!known) {
        facts[path] = fact

        continue
      }

      if (!sameValue(known.value, fact.value)) {
        addConflict(conflicts, path, [
          { value: known.value, quote: known.quote ?? '' },
          { value: fact.value, quote: fact.quote ?? '' }
        ])
        delete facts[path]
      }
    }
  }

  // Противоречие — это два разных прочтения. Запись с единственным вариантом означает,
  // что модель не решилась записать значение фактом: в датасет оно и так не попало,
  // а замечание о «противоречии» с самим собой инженеру ничего не даёт.
  return { facts, conflicts: conflicts.filter(conflict => conflict.variants.length > 1) }
}

function addConflict(conflicts: TextFactConflict[], path: string, variants: TextFactConflict['variants']): void {
  const existing = conflicts.find(conflict => conflict.path === path)

  if (!existing) {
    conflicts.push({ path, variants: [...variants] })

    return
  }

  for (const variant of variants) {
    if (!existing.variants.some(known => sameValue(known.value, variant.value))) {
      existing.variants.push(variant)
    }
  }
}

/** Сравнение значений: у строк не считаются расхождением регистр и лишние пробелы. */
function sameValue(left: unknown, right: unknown): boolean {
  if (typeof left === 'string' && typeof right === 'string') {
    return normalize(left) === normalize(right)
  }

  return JSON.stringify(left) === JSON.stringify(right)
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Контроль дословности цитат в ответе по одному фрагменту. Факт остаётся, только если его
 * цитата действительно находится в разобранном тексте: цитата — единственное, чем инженер
 * проверяет факт, и ненаходимая цитата обесценивает проверку.
 *
 * Замерено на записанных ответах живой модели (промпт 1.3.0, 96 фактов из настоящего ТЗК):
 * проверка отсекла 4 факта, и все четыре — цитаты, склеенные через многоточие из разных
 * концов предложения; ни одной дословной цитаты она не забраковала. Запрет на многоточие
 * в промпте эту склейку не убирает (4 прогона из 4 повторяют её на одном и том же поле),
 * поэтому гарантия держится кодом, а промпт лишь снижает частоту.
 */
export function dropUnquotedFacts(result: TextExtraction, source: string): {
  facts: Record<string, TextFact>
  findings: CriticFinding[]
} {
  const haystack = normalize(source)
  const facts: Record<string, TextFact> = {}
  const findings: CriticFinding[] = []

  for (const [path, fact] of Object.entries(result.facts)) {
    const quote = fact.quote ?? ''

    if (fact.value === null || haystack.includes(normalize(quote))) {
      facts[path] = fact

      continue
    }

    findings.push({
      path,
      issue:
        `Цитата-основание не найдена в тексте документа: «${quote}». Значение ${JSON.stringify(fact.value)} ` +
        'не перенесено в датасет — проверить его по цитате невозможно.',
      severity: 'warn',
      suggestion: 'Найти сведение в документе и внести значение правкой извлечения, если оно там действительно есть.'
    })
  }

  return { facts, findings }
}

/**
 * Противоречие — замечание уровня warn: значение в датасет не попало вовсе, поэтому
 * ошибочных данных оно принести не может, но инженер должен увидеть оба прочтения.
 */
export function conflictFinding(conflict: TextFactConflict): CriticFinding {
  const variants = conflict.variants
    .map(variant => `«${JSON.stringify(variant.value)}» (${variant.quote})`)
    .join(' и ')

  return {
    path: conflict.path,
    issue: `В тексте документа по этому полю встречаются разные значения: ${variants}. Значение не перенесено в датасет.`,
    severity: 'warn',
    suggestion: 'Выбрать верное значение по первоисточнику и внести его правкой извлечения.'
  }
}

/** Документ длиннее предела разбора: часть текста не прочитана — это важно знать при приёмке. */
export function truncationFinding(chars: number): CriticFinding {
  return {
    path: '',
    issue: `Документ длиннее предела разбора: прочитано ${chars} знаков, остальной текст не анализировался.`,
    severity: 'warn',
    suggestion: 'Проверить, не остались ли за пределом разбора нужные сведения, и при необходимости внести их вручную.'
  }
}
