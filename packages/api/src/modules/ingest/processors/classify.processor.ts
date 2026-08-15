import { InjectQueue, Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import type { Repository } from 'typeorm'

import { LlmClient, systemMessage, userMessage } from '../../../common/llm/llm.client'
import { PromptRegistry } from '../../../common/llm/prompt.registry'
import { StorageService } from '../../../common/storage/storage.service'
import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { loadAsset, loadWorkImage } from '../asset-image'
import { ExtractionResultEntity } from '../entities/extraction-result.entity'
import { upsertExtraction } from '../extraction.store'
import { IngestJobRunner } from '../ingest-job.runner'
import { ELEMENT_KEYS, QUEUE_BY_STAGE, STAGE_PROMPT } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { requestValidatedJson } from '../llm-request'
import { enqueueStage, workerOptions } from '../queue.options'
import type { StageJobData } from '../queue.options'
import { SCHEMA_VERSION, validateMediaClassification } from '../schemas/llm-output.schemas'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

const PROMPT = STAGE_PROMPT.classify

@Processor(QUEUE_BY_STAGE.classify, workerOptions())
export class ClassifyProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'classify'

  constructor(
    runner: IngestJobRunner,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly storage: StorageService,
    private readonly llm: LlmClient,
    private readonly prompts: PromptRegistry,
    @InjectQueue(QUEUE_BY_STAGE.extract) private readonly extractQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.passport) private readonly passportQueue: Queue<StageJobData>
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
      element_keys: ELEMENT_KEYS
    }

    const { data, logS3Key } = await requestValidatedJson(
      this.llm,
      [
        systemMessage(prompt.text),
        userMessage(`Классифицируй изображение.\n\nСлужебные данные:\n${JSON.stringify(context, null, 2)}`, [image])
      ],
      { promptName: prompt.name, promptVersion: prompt.version, stage: this.stage, assetId },
      validateMediaClassification
    )

    asset.semanticType = data.type
    await this.assets.save(asset)

    await upsertExtraction(this.extractions, {
      assetId,
      buildingId: asset.buildingId,
      type: 'media_classification',
      payload: data as unknown as Record<string, unknown>,
      confidence: null,
      schemaVersion: SCHEMA_VERSION,
      promptVersion: prompt.version
    })

    if (data.type === 'defect_photo') {
      await enqueueStage(this.extractQueue, 'extract', assetId)
    }

    if (data.type === 'passport_doc_page') {
      await enqueueStage(this.passportQueue, 'passport', assetId)
    }

    return { logS3Key }
  }
}
