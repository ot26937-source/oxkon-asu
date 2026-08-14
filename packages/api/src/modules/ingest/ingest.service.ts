import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { ExtractionResultEntity } from './entities/extraction-result.entity'
import { IngestJobEntity } from './entities/ingest-job.entity'
import type { IngestSummaryDto, StageSummaryDto } from './dto/ingest-summary.dto'
import type { ListExtractionsQueryDto } from './dto/list-extractions-query.dto'
import type { StartIngestDto } from './dto/start-ingest.dto'
import { IngestJobRunner } from './ingest-job.runner'
import { INGEST_STAGES, QUEUE_BY_STAGE } from './ingest.constants'
import { enqueueStage } from './queue.options'
import type { StageJobData } from './queue.options'

@Injectable()
export class IngestService {
  constructor(
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    @InjectRepository(IngestJobEntity) private readonly jobs: Repository<IngestJobEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly runner: IngestJobRunner,
    @InjectQueue(QUEUE_BY_STAGE.preprocess) private readonly preprocessQueue: Queue<StageJobData>
  ) {}

  /** Ставит первую стадию конвейера; повторный вызов не создаёт вторую джобу (jobId). */
  async start(buildingId: string, dto: StartIngestDto): Promise<IngestJobEntity[]> {
    const assets = await this.assets.find({
      where: { buildingId, ...(dto.assetIds?.length ? { id: In(dto.assetIds) } : {}) },
      order: { createdAt: 'ASC' }
    })

    const jobs: IngestJobEntity[] = []

    // Конвейер фото: обрабатываются только изображения (есть рабочая копия).
    for (const asset of assets.filter(asset => asset.s3KeyWork)) {
      jobs.push(await this.runner.findOrCreate(asset.id, 'preprocess'))
      await enqueueStage(this.preprocessQueue, 'preprocess', asset.id)
    }

    return jobs
  }

  async getJob(id: string): Promise<IngestJobEntity> {
    const job = await this.jobs.findOne({ where: { id } })

    if (!job) {
      throw new NotFoundException(`Ingest job with id ${id} not found`)
    }

    return job
  }

  async summary(buildingId: string): Promise<IngestSummaryDto> {
    const assets = await this.assets.find({ where: { buildingId }, select: ['id', 's3KeyWork'] })
    const assetIds = assets.filter(asset => asset.s3KeyWork).map(asset => asset.id)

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
