import { Logger } from '@nestjs/common'
import type { FindOptionsWhere, Repository } from 'typeorm'

import { ExtractionResultEntity } from './entities/extraction-result.entity'
import type { ExtractionType } from './entities/extraction-result.entity'

const logger = new Logger('ExtractionStore')

type Finding = Record<string, unknown>

export interface ExtractionInput {
  assetId: string | null
  buildingId: string
  type: ExtractionType
  payload: Record<string, unknown>
  confidence: number | null
  schemaVersion: string
  promptVersion: string
  /** Замечания, найденные самой стадией (например, чужой адрес на странице паспорта). */
  findings?: Finding[] | null
  /** Предмет записи без файла-источника (черновик раздела); у извлечений из медиа не задан. */
  subjectKey?: string
}

/**
 * Одна запись на предмет разбора: (asset, type) для медиа, (building, type, subjectKey) для
 * записей без файла. Повтор перезаписывает результат, а не плодит дубли.
 * Исключение — запись, которую уже посмотрел человек: его решение важнее нового ответа LLM,
 * поэтому проверенная запись остаётся нетронутой (перезапрос — только через ревью этапа 4).
 */
export async function upsertExtraction(
  repository: Repository<ExtractionResultEntity>,
  input: ExtractionInput
): Promise<ExtractionResultEntity> {
  // Записи по ассетам всегда приходят с assetId, записи по предмету — с subjectKey.
  const subject: FindOptionsWhere<ExtractionResultEntity> = input.subjectKey
    ? { buildingId: input.buildingId, type: input.type, subjectKey: input.subjectKey }
    : { assetId: input.assetId as string, type: input.type }
  const existing = await repository.findOne({ where: subject })

  if (existing && existing.reviewStatus !== 'pending_review') {
    logger.log(
      `Extraction ${input.type} of ${input.subjectKey ?? `asset ${input.assetId}`} is already reviewed ` +
        `(${existing.reviewStatus}) — keeping it`
    )

    return existing
  }

  const entity =
    existing ??
    repository.create({
      assetId: input.assetId,
      buildingId: input.buildingId,
      subjectKey: input.subjectKey ?? null
    })

  Object.assign(entity, {
    type: input.type,
    payload: input.payload,
    confidence: input.confidence,
    schemaVersion: input.schemaVersion,
    promptVersion: input.promptVersion,
    reviewStatus: 'pending_review',
    findings: mergeFindings(existing?.findings ?? null, input.findings ?? null)
  })

  return repository.save(entity)
}

/** Данные, которыми пользуется сборка датасета: правка инженера важнее исходного ответа LLM. */
export function effectivePayload(extraction: ExtractionResultEntity): Record<string, unknown> {
  return extraction.reviewedPayload ?? extraction.payload
}

/**
 * Стадия переписывает только свои замечания. Чужие помечены источником (dataset-critic ставит
 * source) и переживают повторный прогон: иначе перезапуск стадии снимал бы блокировку accept,
 * поставленную критиком. Собственные замечания стадии метки не несут — их и заменяет новый ответ.
 */
function mergeFindings(existing: Finding[] | null, incoming: Finding[] | null): Finding[] | null {
  const merged = [...(existing ?? []).filter(finding => finding.source !== undefined), ...(incoming ?? [])]

  return merged.length > 0 ? merged : null
}

/**
 * Замечание описывает конкретный payload. Человек его переписал (edit) или отклонил запись
 * (reject) — замечание перестало описывать данные: помечается устаревшим. Оно остаётся в истории
 * ревью, но больше не блокирует accept, иначе правка загоняла бы запись в тупик.
 */
export function obsoleteFindings(findings: Finding[] | null): Finding[] | null {
  const at = new Date().toISOString()

  return findings?.map(finding => (finding.obsoletedAt ? finding : { ...finding, obsoletedAt: at })) ?? null
}

/** Замечания, которые ещё описывают текущий payload. */
export function activeFindings(findings: Finding[] | null): Finding[] {
  return (findings ?? []).filter(finding => !finding.obsoletedAt)
}
