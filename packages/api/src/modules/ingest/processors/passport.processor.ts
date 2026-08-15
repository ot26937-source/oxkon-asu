import { Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import { Not } from 'typeorm'
import type { Repository } from 'typeorm'

import { LlmClient, systemMessage, userMessage } from '../../../common/llm/llm.client'
import { PromptRegistry } from '../../../common/llm/prompt.registry'
import { StorageService } from '../../../common/storage/storage.service'
import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { loadAsset, loadWorkImage } from '../asset-image'
import { ExtractionResultEntity } from '../entities/extraction-result.entity'
import { effectivePayload, upsertExtraction } from '../extraction.store'
import { IngestJobRunner } from '../ingest-job.runner'
import { QUEUE_BY_STAGE, STAGE_PROMPT } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { requestValidatedJson } from '../llm-request'
import { workerOptions } from '../queue.options'
import { SCHEMA_VERSION, validatePassportExtraction } from '../schemas/llm-output.schemas'
import type { CriticFinding, PassportExtraction, PassportField } from '../schemas/llm-output.schemas'
import { PASSPORT_FIELD_SPECS } from '../schemas/passport.fields'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

const PROMPT = STAGE_PROMPT.passport

const ADDRESS_PATH = 'object.address'

/**
 * Страница паспорта здания: строки паспорта извлекаются постранично, по одной записи на ассет.
 * Слияние страниц в единый черновик делает сборка датасета — значения приходят уже
 * плоскими путями датасета, и одинаковый путь с другой страницы просто перекрывает прежний.
 */
@Processor(QUEUE_BY_STAGE.passport, workerOptions())
export class PassportProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'passport'

  constructor(
    runner: IngestJobRunner,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly storage: StorageService,
    private readonly llm: LlmClient,
    private readonly prompts: PromptRegistry
  ) {
    super(runner)
  }

  protected async run(assetId: string): Promise<StageOutcome> {
    const asset = await loadAsset(this.assets, assetId)
    const image = await loadWorkImage(this.storage, asset)
    const prompt = this.prompts.load(PROMPT.name, PROMPT.version)

    const context = {
      file_name: asset.originalName,
      folder_path: asset.folderPath,
      known_address: await this.knownAddress(asset),
      fields: PASSPORT_FIELD_SPECS
    }

    const { data, logS3Key } = await requestValidatedJson(
      this.llm,
      [
        systemMessage(prompt.text),
        userMessage(
          `Извлеки данные страницы паспорта здания.\n\nСлужебные данные:\n${JSON.stringify(context, null, 2)}`,
          [image]
        )
      ],
      { promptName: prompt.name, promptVersion: prompt.version, stage: this.stage, assetId },
      validatePassportExtraction
    )

    const fields = readableFields(data)

    await upsertExtraction(this.extractions, {
      assetId,
      buildingId: asset.buildingId,
      type: 'passport_extraction',
      // Незаполненные поля (value: null) в payload не хранятся: путь без значения ничего
      // не описывает, а в датасете обернулся бы затиранием значения с соседней страницы.
      payload: { ...flags(data), ...fields },
      confidence: overallConfidence(fields),
      schemaVersion: SCHEMA_VERSION,
      promptVersion: prompt.version,
      findings: data.address_mismatch === true ? [addressMismatchFinding(context.known_address)] : null
    })

    return { logS3Key }
  }

  /**
   * Адрес, прочитанный на других страницах этого комплекта: с ним модель сверяет адрес
   * текущей страницы. Расхождение — признак того, что в папку попали чужие страницы.
   */
  private async knownAddress(asset: MediaAssetEntity): Promise<string | null> {
    const others = await this.extractions.find({
      where: { buildingId: asset.buildingId, type: 'passport_extraction', assetId: Not(asset.id) },
      order: { createdAt: 'ASC' }
    })

    for (const extraction of others) {
      const address = effectivePayload(extraction)[ADDRESS_PATH]

      if (isPassportField(address) && typeof address.value === 'string') {
        return address.value
      }
    }

    return null
  }
}

function isPassportField(value: unknown): value is PassportField {
  return typeof value === 'object' && value !== null && 'value' in value
}

function flags(data: PassportExtraction): Record<string, boolean> {
  return {
    ...(data.not_a_passport === true ? { not_a_passport: true } : {}),
    ...(data.address_mismatch === true ? { address_mismatch: true } : {})
  }
}

function readableFields(data: PassportExtraction): Record<string, PassportField> {
  const fields: Record<string, PassportField> = {}

  for (const [path, field] of Object.entries(data)) {
    if (isPassportField(field) && field.value !== null) {
      fields[path] = field
    }
  }

  return fields
}

/** Уверенность записи — по самому сомнительному прочитанному полю. */
function overallConfidence(fields: Record<string, PassportField>): number | null {
  const values = Object.values(fields).map(field => field.confidence)

  return values.length === 0 ? null : Math.min(...values)
}

/** Адрес чужого здания на странице — риск №1 плана: принять такую запись в один клик нельзя. */
function addressMismatchFinding(knownAddress: string | null): CriticFinding {
  return {
    path: ADDRESS_PATH,
    issue: `На странице читается адрес, отличный от адреса объекта${knownAddress ? ` «${knownAddress}»` : ''}: страница может относиться к другому зданию.`,
    severity: 'error',
    suggestion: 'Проверить, к какому объекту относится страница, и при необходимости отклонить извлечение.'
  }
}
