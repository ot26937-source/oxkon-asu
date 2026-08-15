import { InjectQueue, Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import type { Queue } from 'bullmq'
import type { Repository } from 'typeorm'

import { LlmClient, systemMessage, userMessage } from '../../../common/llm/llm.client'
import { PromptRegistry } from '../../../common/llm/prompt.registry'
import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { loadAsset } from '../asset-image'
import { ExtractionResultEntity } from '../entities/extraction-result.entity'
import { upsertExtraction } from '../extraction.store'
import { IngestJobRunner } from '../ingest-job.runner'
import { QUEUE_BY_STAGE, STAGE_PROMPT } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { requestValidatedJson } from '../llm-request'
import { enqueueStage, workerOptions } from '../queue.options'
import type { StageJobData } from '../queue.options'
import { SCHEMA_VERSION, validateTextExtraction } from '../schemas/llm-output.schemas'
import type { CriticFinding, TextExtraction, TextFact } from '../schemas/llm-output.schemas'
import { PASSPORT_FIELD_SPECS } from '../schemas/passport.fields'
import { MIN_PDF_CHARS_PER_PAGE, TextExtractorClient } from '../text-extractor.client'
import type { ExtractedText } from '../text-extractor.client'
import { conflictFinding, dropUnquotedFacts, mergeChunkResults, splitIntoChunks, truncationFinding } from '../text-facts'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

const PROMPT = STAGE_PROMPT.text

/**
 * Текстовый документ из папки объекта (docx, pdf, txt) → факты с цитатами.
 *
 * Запись кладётся типом passport_extraction: сборка датасета разбирает именно его и ждёт
 * плоскую карту «путь датасета → {value, confidence, quote}». Источник факта различается
 * не типом записи, а ассетом, на который она ссылается; отдельный тип потребовал бы правки
 * сборки датасета, а её трогать нельзя — да и делала бы она с фактами ровно то же самое.
 */
@Processor(QUEUE_BY_STAGE.text, workerOptions())
export class TextProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'text'

  constructor(
    runner: IngestJobRunner,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly extractor: TextExtractorClient,
    private readonly llm: LlmClient,
    private readonly prompts: PromptRegistry,
    @InjectQueue(QUEUE_BY_STAGE.pages) private readonly pagesQueue: Queue<StageJobData>
  ) {
    super(runner)
  }

  protected async run(assetId: string): Promise<StageOutcome> {
    const asset = await loadAsset(this.assets, assetId)
    const document = await this.extractor.extract(asset.s3KeyRaw, asset.originalName)

    if (isScan(document)) {
      // Скан без пригодного текстового слоя: его разбирают как изображение —
      // страницы растеризуются и идут обычным фото-конвейером (classify → passport).
      await enqueueStage(this.pagesQueue, 'pages', assetId)

      this.logger.log(
        `Document ${assetId}: ${document.pages} page(s), ${document.charsPerPage?.toFixed(1)} chars/page — ` +
          'no usable text layer, queued for rasterization'
      )

      return {}
    }

    if (document.text.trim() === '') {
      throw new UnrecoverableError(`Document ${assetId} has no extractable text layer`)
    }

    const prompt = this.prompts.load(PROMPT.name, PROMPT.version)
    const chunks = splitIntoChunks(document.text)
    const results: TextExtraction[] = []
    const quoteFindings: CriticFinding[] = []
    let logS3Key: string | null = null

    for (const [index, chunk] of chunks.entries()) {
      const context = {
        file_name: asset.originalName,
        folder_path: asset.folderPath,
        chunk: `${index + 1} из ${chunks.length}`,
        fields: PASSPORT_FIELD_SPECS
      }

      const result = await requestValidatedJson(
        this.llm,
        [
          systemMessage(prompt.text),
          userMessage(
            `Извлеки факты из фрагмента документа.\n\nСлужебные данные:\n${JSON.stringify(context, null, 2)}\n\nТекст фрагмента:\n${chunk}`
          )
        ],
        { promptName: prompt.name, promptVersion: prompt.version, stage: this.stage, assetId },
        validateTextExtraction
      )

      // Дословность цитаты проверяется по тому фрагменту, который модель и читала.
      const verified = dropUnquotedFacts(result.data, chunk)

      results.push({ facts: verified.facts, conflicts: result.data.conflicts })
      quoteFindings.push(...verified.findings)
      logS3Key = result.logS3Key ?? logS3Key
    }

    const { facts, conflicts } = mergeChunkResults(results)
    const findings: CriticFinding[] = [
      ...conflicts.map(conflictFinding),
      ...quoteFindings,
      ...(document.truncated ? [truncationFinding(document.chars)] : [])
    ]

    await upsertExtraction(this.extractions, {
      assetId,
      buildingId: asset.buildingId,
      type: 'passport_extraction',
      payload: facts,
      confidence: overallConfidence(facts),
      schemaVersion: SCHEMA_VERSION,
      promptVersion: prompt.version,
      findings: findings.length > 0 ? findings : null
    })

    this.logger.log(
      `Document ${assetId}: ${document.chars} chars in ${chunks.length} chunk(s), ` +
        `${Object.keys(facts).length} facts, ${conflicts.length} conflict(s), ` +
        `${quoteFindings.length} fact(s) dropped for an unverifiable quote`
    )

    return { logS3Key }
  }
}

/**
 * PDF, у которого нечего читать текстом: слоя нет вовсе или в нём одни колонцифры и штампы.
 * Прочие форматы сюда не попадают: пустой docx — это битый файл, а не скан.
 */
function isScan(document: ExtractedText): boolean {
  return document.format === 'pdf' && (document.charsPerPage ?? 0) < MIN_PDF_CHARS_PER_PAGE
}

/** Уверенность записи — по самому сомнительному прочитанному факту. */
function overallConfidence(facts: Record<string, TextFact>): number | null {
  const values = Object.values(facts).map(fact => fact.confidence)

  return values.length === 0 ? null : Math.min(...values)
}
