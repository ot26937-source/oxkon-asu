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
      // 4xx от LLM детерминирован: повторять такой запрос бессмысленно на любом уровне.
      const noRetry = (error as { noRetry?: boolean }).noRetry === true
      const final =
        rejected || noRetry || error instanceof UnrecoverableError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1)
      const message = (error as Error).message
      const logS3Key = rejected ? error.logS3Key : ((error as { logS3Key?: string | null }).logS3Key ?? null)

      await this.runner.fail(row, message, final, logS3Key)
      this.logger.warn(`${this.stage} failed for asset ${job.data.assetId} (final=${final}): ${message}`)

      // Невалидный выход LLM уже отработал повтор с фидбеком — сетевые ретраи здесь не помогут.
      throw rejected || noRetry ? new UnrecoverableError(message) : error
    }
  }

  protected abstract run(assetId: string): Promise<StageOutcome>
}
