import { createHash } from 'node:crypto'

import type { JobsOptions, WorkerOptions } from 'bullmq'

import type { DocumentMode } from './entities/document-job.entity'

export const DOCUMENT_RENDER_QUEUE = 'documents.render'

/** Сетевых попыток столько же, сколько у стадий конвейера; отказ doc-render (422) не ретраится вовсе. */
export const RENDER_ATTEMPTS = 3

export interface RenderJobData {
  documentJobId: string
}

/** jobId = renderKey: пока джоба живёт в очереди, повторная постановка того же рендера — no-op. */
export function renderJobOptions(renderKey: string): JobsOptions {
  return {
    jobId: renderKey,
    attempts: RENDER_ATTEMPTS,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 1000,
    removeOnFail: 5000
  }
}

export function renderWorkerOptions(): Partial<WorkerOptions> {
  return { concurrency: Number(process.env.WORKER_CONCURRENCY ?? 2) }
}

/**
 * Смоук-рендер новой версии шаблона идёт на golden-датасете (этап 2) — единственном
 * датасете, про который заведомо известно, что он полон. Нет его в бакете — публиковать
 * версию вслепую нельзя, и загрузка отклоняется с явным сообщением.
 */
export const SMOKE_DATASET_S3_KEY = 'golden/tzk-sample.json'

/** Версии шаблона в реестре нет → рендерит шаблон, вшитый в образ doc-render. */
export const BUILTIN_TEMPLATE = 'builtin'

export interface RenderKeyInput {
  buildingId: string
  templateVersionId: string | null
  datasetVersion: number
  mode: DocumentMode
  options: Record<string, unknown> | null
}

/**
 * Ключ генерации: одинаковый вход — один документ. buildingId входит в ключ (в формуле
 * плана его нет): renderKey уникален глобально и в хранилище артефактов doc-render, без
 * объекта два здания с одинаковыми номерами версий схлопнулись бы в один документ.
 * templateVersionId=null пишется как "builtin" — воспроизводимость такого документа
 * держится на теге образа doc-render, поэтому это режим только до наполнения реестра.
 */
export function buildRenderKey(input: RenderKeyInput): string {
  const canonical = stableStringify([
    input.buildingId,
    input.templateVersionId ?? BUILTIN_TEMPLATE,
    input.datasetVersion,
    input.mode,
    input.options ?? {}
  ])

  return `doc.${createHash('sha256').update(canonical).digest('hex').slice(0, 32)}`
}

/** Ключ не должен зависеть от порядка полей в options, пришедших из JSON. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0
    )

    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`).join(',')}}`
  }

  return JSON.stringify(value) ?? 'null'
}
