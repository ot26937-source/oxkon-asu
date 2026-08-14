import { WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { UnrecoverableError } from 'bullmq'
import type { Job } from 'bullmq'

import type { IngestJobRunner } from '../ingest-job.runner'
import type { IngestStage } from '../ingest.constants'
import { LlmOutputRejectedError } from '../llm-request'
import type { StageJobData } from '../queue.options'

export interface StageOutcome {
  logS3Key?: string | null
}

/** Общий жизненный цикл стадии: строка ingest_jobs, финальность попытки, FAILED с причиной. */
export abstract class IngestStageProcessor extends WorkerHost {
  protected abstract readonly stage: IngestStage

  protected readonly logger = new Logger(this.constructor.name)

  constructor(protected readonly runner: IngestJobRunner) {
    super()
  }

  async process(job: Job<StageJobData>): Promise<void> {
    const row = await this.runner.start(job.data.assetId, this.stage)

    try {
      const outcome = await this.run(job.data.assetId)

      await this.runner.complete(row, outcome.logS3Key ?? null)
    } catch (error) {
      const rejected = error instanceof LlmOutputRejectedError
      const final = rejected || error instanceof UnrecoverableError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1)
      const message = (error as Error).message

      await this.runner.fail(row, message, final, rejected ? error.logS3Key : null)
      this.logger.warn(`${this.stage} failed for asset ${job.data.assetId} (final=${final}): ${message}`)

      // Невалидный выход LLM уже отработал повтор с фидбеком — сетевые ретраи здесь не помогут.
      throw rejected ? new UnrecoverableError(message) : error
    }
  }

  protected abstract run(assetId: string): Promise<StageOutcome>
}
