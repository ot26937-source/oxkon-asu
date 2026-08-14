import type { Repository } from 'typeorm'

import { ExtractionResultEntity } from './entities/extraction-result.entity'
import type { ExtractionType } from './entities/extraction-result.entity'

export interface ExtractionInput {
  assetId: string
  buildingId: string
  type: ExtractionType
  payload: Record<string, unknown>
  confidence: number | null
  schemaVersion: string
  promptVersion: string
}

/** Одна запись на (asset, type): повтор джобы перезаписывает результат, а не плодит дубли. */
export async function upsertExtraction(
  repository: Repository<ExtractionResultEntity>,
  input: ExtractionInput
): Promise<ExtractionResultEntity> {
  const existing = await repository.findOne({ where: { assetId: input.assetId, type: input.type } })
  const entity = existing ?? repository.create({ assetId: input.assetId, buildingId: input.buildingId })

  Object.assign(entity, {
    type: input.type,
    payload: input.payload,
    confidence: input.confidence,
    schemaVersion: input.schemaVersion,
    promptVersion: input.promptVersion,
    reviewStatus: 'pending_review',
    findings: null
  })

  return repository.save(entity)
}
