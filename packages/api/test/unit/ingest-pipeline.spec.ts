import { UnrecoverableError } from 'bullmq'
import type { Job } from 'bullmq'

import { PromptRegistry } from '../../src/common/llm/prompt.registry'
import type { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import type { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestJobRunner } from '../../src/modules/ingest/ingest-job.runner'
import { buildJobId, promptVersionForStage } from '../../src/modules/ingest/ingest.constants'
import { ClassifyProcessor } from '../../src/modules/ingest/processors/classify.processor'
import { ExtractProcessor } from '../../src/modules/ingest/processors/extract.processor'
import type { StageJobData } from '../../src/modules/ingest/queue.options'
import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af001'
const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af002'

const classification = {
  type: 'defect_photo',
  element_key: 'facade_walls',
  quality: 'ok',
  reason: 'Кирпичная стена с трещиной'
}

const defects = {
  element_key: 'facade_walls',
  caption: 'Наружная стена. Трещина в кладке.',
  not_visible: false,
  defects: [
    { text: 'Вертикальная трещина раскрытием до 3 мм.', cause_hypothesis: 'atmospheric', severity_hint: 'moderate', confidence: 0.9 },
    { text: 'Выветривание раствора из швов кладки.', cause_hypothesis: null, severity_hint: 'minor', confidence: 0.6 }
  ]
}

function repositoryStub<T extends { id?: string }>(seed: T[] = []) {
  const rows: T[] = [...seed]

  return {
    rows,
    findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
      return rows.find(row => Object.entries(where).every(([key, value]) => (row as never)[key] === value)) ?? null
    }),
    create: jest.fn((data: Partial<T>) => ({ ...data }) as T),
    save: jest.fn(async (entity: T) => {
      if (!entity.id) {
        entity.id = `row-${rows.length + 1}`
      }

      if (!rows.includes(entity)) {
        rows.push(entity)
      }

      return entity
    })
  }
}

function asset(overrides: Partial<MediaAssetEntity> = {}): MediaAssetEntity {
  return {
    id: assetId,
    buildingId,
    originalName: 'IMG_1.JPG',
    folderPath: 'Объект/Фото',
    s3KeyWork: `work/${buildingId}/abc.jpg`,
    s3KeyRaw: `raw/${buildingId}/abc.jpg`,
    semanticType: null,
    ...overrides
  } as MediaAssetEntity
}

function bullJob(attemptsMade = 0, attempts = 3): Job<StageJobData> {
  return { data: { assetId }, attemptsMade, opts: { attempts } } as Job<StageJobData>
}

type DialogMessage = { role: string; content: unknown }

function llmStub(...contents: string[]) {
  const chat = jest.fn(async (_messages: DialogMessage[], _meta: unknown) => ({
    content: contents.length > 1 ? (contents.shift() as string) : contents[0],
    logS3Key: 'llm-logs/2026-08-14/classify/log.json'
  }))

  return { chat }
}

function harness(assets = repositoryStub<MediaAssetEntity>([asset()])) {
  const jobs = repositoryStub<IngestJobEntity>()
  const extractions = repositoryStub<ExtractionResultEntity>()

  return {
    assets,
    jobs,
    extractions,
    runner: new IngestJobRunner(jobs as never),
    storage: { getBuffer: jest.fn(async () => Buffer.from('image-bytes')) },
    prompts: new PromptRegistry(),
    queue: { add: jest.fn(async () => undefined) },
    passportQueue: { add: jest.fn(async () => undefined) }
  }
}

describe('Ingest pipeline processors', () => {
  test('classify writes semanticType, an extraction result and queues the defect extraction', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify(classification))

    const processor = new ClassifyProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts,
      h.queue as never,
      h.passportQueue as never
    )

    await processor.process(bullJob())

    expect(h.assets.rows[0].semanticType).toBe('defect_photo')

    expect(h.extractions.rows).toHaveLength(1)
    expect(h.extractions.rows[0]).toMatchObject({
      assetId,
      buildingId,
      type: 'media_classification',
      payload: classification,
      confidence: null,
      schemaVersion: '1.0.0',
      promptVersion: promptVersionForStage('classify'),
      reviewStatus: 'pending_review'
    })

    expect(h.jobs.rows[0]).toMatchObject({
      assetId,
      stage: 'classify',
      status: 'completed',
      attempts: 1,
      pipelineVersion: '1.0.0',
      promptVersion: promptVersionForStage('classify'),
      llmLogS3Key: 'llm-logs/2026-08-14/classify/log.json'
    })

    // Изображение уходит в запрос как отдельная часть мультимодального сообщения.
    const messages = llm.chat.mock.calls[0][0]
    const parts = messages[1].content as Array<Record<string, unknown>>

    expect(messages[0].role).toBe('system')
    expect(parts[1]).toEqual({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${Buffer.from('image-bytes').toString('base64')}` }
    })
    expect(JSON.stringify(parts[0])).toContain('facade_walls')

    expect(h.queue.add).toHaveBeenCalledTimes(1)
    expect((h.queue.add as jest.Mock).mock.calls[0][2].jobId).toBe(
      buildJobId(assetId, 'extract', promptVersionForStage('extract'))
    )
  })

  test('classify does not queue extraction for a non-defect image', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify({ ...classification, type: 'general_view', element_key: null }))

    const processor = new ClassifyProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts,
      h.queue as never,
      h.passportQueue as never
    )

    await processor.process(bullJob())

    expect(h.assets.rows[0].semanticType).toBe('general_view')
    expect(h.queue.add).not.toHaveBeenCalled()
  })

  test('classify routes a passport page to the passport stage instead of the defect extraction', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify({ ...classification, type: 'passport_doc_page', element_key: null }))

    const processor = new ClassifyProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts,
      h.queue as never,
      h.passportQueue as never
    )

    await processor.process(bullJob())

    expect(h.assets.rows[0].semanticType).toBe('passport_doc_page')
    expect(h.queue.add).not.toHaveBeenCalled()
    expect(h.passportQueue.add).toHaveBeenCalledTimes(1)
    expect((h.passportQueue.add as jest.Mock).mock.calls[0][2].jobId).toBe(
      buildJobId(assetId, 'passport', promptVersionForStage('passport'))
    )
  })

  test('extract stores defects with the lowest confidence of the findings', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify(defects))

    const processor = new ExtractProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts
    )

    await processor.process(bullJob())

    expect(h.extractions.rows[0]).toMatchObject({
      type: 'defect_extraction',
      payload: defects,
      confidence: 0.6,
      promptVersion: promptVersionForStage('extract'),
      reviewStatus: 'pending_review'
    })
    expect(h.jobs.rows[0].status).toBe('completed')
  })

  test('re-running a stage updates the same extraction row instead of duplicating it', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify(defects))

    const processor = new ExtractProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts
    )

    await processor.process(bullJob())
    await processor.process(bullJob())

    expect(h.extractions.rows).toHaveLength(1)
    expect(h.jobs.rows).toHaveLength(1)
    expect(h.jobs.rows[0].attempts).toBe(2)
  })

  test('invalid JSON is retried once with the validation error, then the job fails for good', async () => {
    const h = harness()
    const llm = llmStub('это не json', 'это тоже не json')

    const processor = new ClassifyProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts,
      h.queue as never,
      h.passportQueue as never
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)

    expect(llm.chat).toHaveBeenCalledTimes(2)

    const secondDialog = llm.chat.mock.calls[1][0]

    expect(secondDialog).toHaveLength(4)
    expect(secondDialog[2]).toEqual({ role: 'assistant', content: 'это не json' })
    expect(secondDialog[3].role).toBe('user')
    expect(secondDialog[3].content).toContain('Ответ отклонён валидатором')

    expect(h.jobs.rows[0]).toMatchObject({ status: 'failed', attempts: 1 })
    expect(h.jobs.rows[0].error).toContain('LLM output rejected')
    expect(h.jobs.rows[0].llmLogS3Key).toBe('llm-logs/2026-08-14/classify/log.json')
    expect(h.extractions.rows).toHaveLength(0)
  })

  test('a schema violation is treated the same way as broken JSON', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify({ ...classification, type: 'катастрофа' }))

    const processor = new ClassifyProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts,
      h.queue as never,
      h.passportQueue as never
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)

    expect(llm.chat).toHaveBeenCalledTimes(2)
    expect(h.jobs.rows[0].status).toBe('failed')
    expect(h.jobs.rows[0].error).toContain('response/type')
    expect(h.assets.rows[0].semanticType).toBeNull()
  })

  test('a transient failure keeps the job queued while attempts remain', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify(classification))

    h.storage.getBuffer.mockRejectedValueOnce(new Error('MinIO unavailable'))

    const processor = new ClassifyProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llm as never,
      h.prompts,
      h.queue as never,
      h.passportQueue as never
    )

    await expect(processor.process(bullJob(0))).rejects.toThrow('MinIO unavailable')
    expect(h.jobs.rows[0]).toMatchObject({ status: 'queued', attempts: 1, error: 'MinIO unavailable' })

    h.storage.getBuffer.mockRejectedValueOnce(new Error('MinIO unavailable'))
    await expect(processor.process(bullJob(2))).rejects.toThrow('MinIO unavailable')
    expect(h.jobs.rows[0]).toMatchObject({ status: 'failed', attempts: 2 })
  })

  test('a missing asset fails the job immediately', async () => {
    const h = harness(repositoryStub<MediaAssetEntity>())

    const processor = new ExtractProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      h.storage as never,
      llmStub('{}') as never,
      h.prompts
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)
    expect(h.jobs.rows[0].status).toBe('failed')
  })
})
