import { Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { LlmClient, systemMessage, userMessage } from '../../../common/llm/llm.client'
import { PromptRegistry } from '../../../common/llm/prompt.registry'
import { StorageService } from '../../../common/storage/storage.service'
import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { loadAsset, loadWorkImage } from '../asset-image'
import { ExtractionResultEntity } from '../entities/extraction-result.entity'
import { upsertExtraction } from '../extraction.store'
import { IngestJobRunner } from '../ingest-job.runner'
import { DEFECT_CAUSES, ELEMENT_KEYS, QUEUE_BY_STAGE, STAGE_PROMPT } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { requestValidatedJson } from '../llm-request'
import { workerOptions } from '../queue.options'
import { SCHEMA_VERSION, validateDefectExtraction } from '../schemas/llm-output.schemas'
import type { DefectExtraction } from '../schemas/llm-output.schemas'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

const PROMPT = STAGE_PROMPT.extract

/** Уверенность записи — по самому сомнительному из найденных дефектов. */
function overallConfidence(data: DefectExtraction): number | null {
  return data.defects.length === 0 ? null : Math.min(...data.defects.map(defect => defect.confidence))
}

@Processor(QUEUE_BY_STAGE.extract, workerOptions())
export class ExtractProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'extract'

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
      element_keys: ELEMENT_KEYS,
      defect_causes: DEFECT_CAUSES
    }

    const { data, logS3Key } = await requestValidatedJson(
      this.llm,
      [
        systemMessage(prompt.text),
        userMessage(`Опиши дефекты на изображении.\n\nСлужебные данные:\n${JSON.stringify(context, null, 2)}`, [image])
      ],
      { promptName: prompt.name, promptVersion: prompt.version, stage: this.stage, assetId },
      validateDefectExtraction
    )

    await upsertExtraction(this.extractions, {
      assetId,
      buildingId: asset.buildingId,
      type: 'defect_extraction',
      payload: data as unknown as Record<string, unknown>,
      confidence: overallConfidence(data),
      schemaVersion: SCHEMA_VERSION,
      promptVersion: prompt.version
    })

    return { logS3Key }
  }
}
