import { InjectQueue } from '@nestjs/bullmq'
import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { applyMergePatch } from '../../common/json-merge-patch'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { ExtractionResultEntity } from './entities/extraction-result.entity'
import { IngestJobEntity } from './entities/ingest-job.entity'
import type { IngestSummaryDto, StageSummaryDto } from './dto/ingest-summary.dto'
import type { ListExtractionsQueryDto } from './dto/list-extractions-query.dto'
import type { ReviewExtractionDto } from './dto/review-extraction.dto'
import type { StartIngestDto } from './dto/start-ingest.dto'
import { activeFindings, effectivePayload, obsoleteFindings } from './extraction.store'
import { IngestJobRunner } from './ingest-job.runner'
import { INGEST_STAGES, QUEUE_BY_STAGE } from './ingest.constants'
import type { IngestStage } from './ingest.constants'
import { enqueueStage } from './queue.options'
import type { StageJobData } from './queue.options'

@Injectable()
export class IngestService {
  constructor(
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    @InjectRepository(IngestJobEntity) private readonly jobs: Repository<IngestJobEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly runner: IngestJobRunner,
    @InjectQueue(QUEUE_BY_STAGE.preprocess) private readonly preprocessQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.classify) private readonly classifyQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.extract) private readonly extractQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.passport) private readonly passportQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.frames) private readonly framesQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.text) private readonly textQueue: Queue<StageJobData>,
    @InjectQueue(QUEUE_BY_STAGE.pages) private readonly pagesQueue: Queue<StageJobData>
  ) {}

  /**
   * Ставит первую незавершённую стадию конвейера. Джоба в очереди живёт недолго
   * (removeOnComplete), поэтому идемпотентность держится на строках ingest_jobs,
   * а не на памяти Redis: уже пройденное не переоплачивается вызовами LLM.
   */
  async start(buildingId: string, dto: StartIngestDto): Promise<IngestJobEntity[]> {
    const assets = await this.assets.find({
      where: { buildingId, ...(dto.assetIds?.length ? { id: In(dto.assetIds) } : {}) },
      order: { createdAt: 'ASC' }
    })

    const jobs: IngestJobEntity[] = []

    for (const asset of assets) {
      const stage = dto.force ? entryStage(asset) : await this.nextStage(asset)

      if (!stage) {
        continue
      }

      jobs.push(await this.runner.findOrCreate(asset.id, stage))
      await enqueueStage(this.queues[stage], stage, asset.id)
    }

    return jobs
  }

  private get queues(): Record<IngestStage, Queue<StageJobData>> {
    return {
      preprocess: this.preprocessQueue,
      classify: this.classifyQueue,
      extract: this.extractQueue,
      passport: this.passportQueue,
      frames: this.framesQueue,
      text: this.textQueue,
      pages: this.pagesQueue
    }
  }

  /** Первая стадия, которую ещё предстоит пройти; null — по этому ассету всё сделано. */
  private async nextStage(asset: MediaAssetEntity): Promise<IngestStage | null> {
    const entry = entryStage(asset)

    if (!entry) {
      return null
    }

    const done = new Set(
      (await this.jobs.find({ where: { assetId: asset.id, status: 'completed' }, select: ['stage'] })).map(
        job => job.stage
      )
    )

    // Видео и текстовые документы — одностадийные ветки: дальше работают уже кадры и факты.
    if (entry !== 'preprocess') {
      return done.has(entry) ? null : entry
    }

    if (!done.has('preprocess')) {
      return 'preprocess'
    }

    if (!done.has('classify')) {
      return 'classify'
    }

    // Страницы паспорта идут в своё извлечение, минуя разбор дефектов.
    if (asset.semanticType === 'passport_doc_page') {
      return done.has('passport') ? null : 'passport'
    }

    // Извлечение дефектов касается только фотографий дефектов.
    return asset.semanticType === 'defect_photo' && !done.has('extract') ? 'extract' : null
  }

  async getJob(id: string): Promise<IngestJobEntity> {
    const job = await this.jobs.findOne({ where: { id } })

    if (!job) {
      throw new NotFoundException(`Ingest job with id ${id} not found`)
    }

    return job
  }

  async summary(buildingId: string): Promise<IngestSummaryDto> {
    const assets = await this.assets.find({ where: { buildingId }, select: ['id', 'kind', 's3KeyWork'] })
    const assetIds = assets.filter(asset => entryStage(asset) !== null).map(asset => asset.id)

    const stages: StageSummaryDto[] = INGEST_STAGES.map(stage => ({
      stage,
      queued: 0,
      running: 0,
      completed: 0,
      failed: 0
    }))

    if (assetIds.length > 0) {
      const rows = await this.jobs.find({ where: { assetId: In(assetIds) }, select: ['stage', 'status'] })

      for (const row of rows) {
        const summary = stages.find(item => item.stage === row.stage)

        if (summary) {
          summary[row.status] += 1
        }
      }
    }

    return { assets: assetIds.length, stages }
  }

  /**
   * Решение инженера по извлечению. Исходный ответ LLM (payload) не меняется никогда:
   * правка кладётся в reviewedPayload, и в датасет идёт именно она.
   * Правка и отклонение делают замечания устаревшими: после осознанной правки accept открыт снова,
   * а новую блокировку ставит только новый прогон критика по уже исправленным данным.
   */
  async review(id: string, dto: ReviewExtractionDto, reviewedBy: string | null): Promise<ExtractionResultEntity> {
    const extraction = await this.extractions.findOne({ where: { id } })

    if (!extraction) {
      throw new NotFoundException(`Extraction result with id ${id} not found`)
    }

    if (dto.action === 'accept' && hasErrorFinding(extraction)) {
      // Замечание severity=error принимается только осознанной правкой или отклонением.
      throw new UnprocessableEntityException(
        `Extraction ${id} has findings with severity "error": accept requires an explicit edit or reject`
      )
    }

    if (dto.action === 'edit') {
      if (!dto.patch) {
        throw new BadRequestException('Review action "edit" requires a patch')
      }

      extraction.reviewedPayload = applyMergePatch(effectivePayload(extraction), dto.patch) as Record<string, unknown>
    }

    if (dto.action !== 'accept') {
      extraction.findings = obsoleteFindings(extraction.findings)
    }

    extraction.reviewStatus = dto.action === 'edit' ? 'edited' : dto.action === 'accept' ? 'accepted' : 'rejected'
    extraction.reviewComment = dto.comment ?? null
    extraction.reviewedBy = reviewedBy

    return this.extractions.save(extraction)
  }

  async listExtractions(buildingId: string, query: ListExtractionsQueryDto): Promise<ExtractionResultEntity[]> {
    return this.extractions.find({
      where: {
        buildingId,
        ...(query.status ? { reviewStatus: query.status } : {}),
        ...(query.type ? { type: query.type } : {})
      },
      order: { createdAt: 'ASC' }
    })
  }
}

/**
 * Ветка конвейера по виду файла: видео режется на кадры, текстовый документ разбирается
 * на факты, изображение идёт обычным фото-конвейером. null — файл конвейеру не по зубам
 * (нет рабочей копии: не изображение и не распознанный вид).
 */
function entryStage(asset: MediaAssetEntity): IngestStage | null {
  if (asset.kind === 'video') {
    return 'frames'
  }

  if (asset.kind === 'document') {
    return 'text'
  }

  return asset.s3KeyWork ? 'preprocess' : null
}

/** Замечания dataset-critic: severity=error блокирует приём «в один клик», пока не устарело. */
function hasErrorFinding(extraction: ExtractionResultEntity): boolean {
  return activeFindings(extraction.findings).some(finding => finding.severity === 'error')
}
