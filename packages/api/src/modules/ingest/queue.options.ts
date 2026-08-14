import type { Queue } from 'bullmq'
import type { JobsOptions, WorkerOptions } from 'bullmq'

import { buildJobId, promptVersionForStage } from './ingest.constants'
import type { IngestStage } from './ingest.constants'

export const JOB_ATTEMPTS = 3

const BACKOFF_BASE_MS = 2000

export interface StageJobData {
  assetId: string
}

/** Экспоненциальный backoff с джиттером: 2с, 4с, 8с ± 50%. */
export function backoffWithJitter(attemptsMade: number): number {
  const delay = BACKOFF_BASE_MS * 2 ** Math.max(0, attemptsMade - 1)

  return Math.round(delay * (0.5 + Math.random() / 2))
}

/** jobId делает повторную постановку той же работы no-op, пока джоба живёт в очереди. */
export function jobOptions(assetId: string, stage: IngestStage): JobsOptions {
  return {
    jobId: buildJobId(assetId, stage, promptVersionForStage(stage)),
    attempts: JOB_ATTEMPTS,
    backoff: { type: 'custom' },
    removeOnComplete: 1000,
    removeOnFail: 5000
  }
}

export function workerOptions(): Partial<WorkerOptions> {
  return {
    concurrency: Number(process.env.WORKER_CONCURRENCY ?? 2),
    settings: { backoffStrategy: backoffWithJitter }
  }
}

export async function enqueueStage(queue: Queue<StageJobData>, stage: IngestStage, assetId: string): Promise<void> {
  await queue.add(stage, { assetId }, jobOptions(assetId, stage))
}
