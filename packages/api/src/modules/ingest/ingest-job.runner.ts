import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { IngestJobEntity } from './entities/ingest-job.entity'
import { PIPELINE_VERSION, promptVersionForStage } from './ingest.constants'
import type { IngestStage } from './ingest.constants'

const ERROR_MAX_LENGTH = 2000

/** Жизненный цикл строки ingest_jobs: одна строка на (asset, stage, версии конвейера и промпта). */
@Injectable()
export class IngestJobRunner {
  constructor(@InjectRepository(IngestJobEntity) private readonly jobs: Repository<IngestJobEntity>) {}

  async findOrCreate(assetId: string, stage: IngestStage): Promise<IngestJobEntity> {
    const key = {
      assetId,
      stage,
      pipelineVersion: PIPELINE_VERSION,
      promptVersion: promptVersionForStage(stage)
    }

    const existing = await this.jobs.findOne({ where: key })

    if (existing) {
      return existing
    }

    return this.jobs.save(this.jobs.create({ ...key, status: 'queued', attempts: 0 }))
  }

  async start(assetId: string, stage: IngestStage): Promise<IngestJobEntity> {
    const job = await this.findOrCreate(assetId, stage)

    job.status = 'running'
    job.attempts += 1
    job.startedAt = new Date()
    job.error = null

    return this.jobs.save(job)
  }

  async complete(job: IngestJobEntity, llmLogS3Key: string | null): Promise<void> {
    job.status = 'completed'
    job.finishedAt = new Date()
    job.llmLogS3Key = llmLogS3Key ?? job.llmLogS3Key

    await this.jobs.save(job)
  }

  /** final=false — попытки ещё остались, джоба вернётся в очередь по backoff. */
  async fail(job: IngestJobEntity, message: string, final: boolean, llmLogS3Key: string | null): Promise<void> {
    job.status = final ? 'failed' : 'queued'
    job.error = message.slice(0, ERROR_MAX_LENGTH)
    job.llmLogS3Key = llmLogS3Key ?? job.llmLogS3Key

    if (final) {
      job.finishedAt = new Date()
    }

    await this.jobs.save(job)
  }
}
