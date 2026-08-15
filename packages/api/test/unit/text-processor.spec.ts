import { UnrecoverableError } from 'bullmq'
import type { Job } from 'bullmq'

import { PromptRegistry } from '../../src/common/llm/prompt.registry'
import type { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import type { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestJobRunner } from '../../src/modules/ingest/ingest-job.runner'
import { buildJobId, promptVersionForStage } from '../../src/modules/ingest/ingest.constants'
import { TextProcessor } from '../../src/modules/ingest/processors/text.processor'
import type { StageJobData } from '../../src/modules/ingest/queue.options'
import { CHUNK_CHARS } from '../../src/modules/ingest/text-facts'
import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af201'
const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af202'

/** Текст, в котором дословно находятся цитаты фикстуры: иначе факт отсеет контроль цитат. */
const source = 'Здание пятиэтажное по адресу: ЛНР, г. Лисичанск, ул. Маресьева, д. 1'

const facts = {
  facts: {
    'object.address': {
      value: 'ЛНР, г. Лисичанск, ул. Маресьева, д. 1',
      confidence: 0.95,
      quote: 'по адресу: ЛНР, г. Лисичанск, ул. Маресьева, д. 1'
    },
    'building.floors': { value: 5, confidence: 0.8, quote: 'Здание пятиэтажное' }
  },
  conflicts: []
}

function repositoryStub<T extends { id?: string }>(seed: T[] = []) {
  const rows: T[] = [...seed]

  return {
    rows,
    findOne: jest.fn(
      async ({ where }: { where: Record<string, unknown> }) =>
        rows.find(row => Object.entries(where).every(([key, value]) => (row as never)[key] === value)) ?? null
    ),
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

function documentAsset(overrides: Partial<MediaAssetEntity> = {}): MediaAssetEntity {
  return {
    id: assetId,
    buildingId,
    kind: 'document',
    originalName: 'Описание объекта.docx',
    folderPath: 'Объект/Документы',
    s3KeyRaw: `raw/${buildingId}/doc.docx`,
    s3KeyWork: null,
    ...overrides
  } as MediaAssetEntity
}

type DialogMessage = { role: string; content: string }

function llmStub(...contents: string[]) {
  const chat = jest.fn(async (_messages: DialogMessage[], _meta: unknown) => ({
    content: contents.length > 1 ? (contents.shift() as string) : contents[0],
    logS3Key: 'llm-logs/2026-08-15/text/log.json'
  }))

  return { chat }
}

function extractorStub(text: string, truncated = false, pdf: { pages: number; charsPerPage: number } | null = null) {
  return {
    extract: jest.fn(async () => ({
      text,
      chars: text.length,
      truncated,
      format: pdf ? ('pdf' as const) : ('docx' as const),
      pages: pdf?.pages ?? null,
      charsPerPage: pdf?.charsPerPage ?? null
    }))
  }
}

function harness() {
  const jobs = repositoryStub<IngestJobEntity>()

  return {
    assets: repositoryStub<MediaAssetEntity>([documentAsset()]),
    extractions: repositoryStub<ExtractionResultEntity>(),
    jobs,
    runner: new IngestJobRunner(jobs as never),
    prompts: new PromptRegistry(),
    pagesQueue: { add: jest.fn(async () => undefined) }
  }
}

function bullJob(): Job<StageJobData> {
  return { data: { assetId }, attemptsMade: 0, opts: { attempts: 3 } } as Job<StageJobData>
}

describe('Text document processor', () => {
  test('stores facts as flat dataset paths the dataset assembly understands', async () => {
    const h = harness()
    const extractor = extractorStub(source)
    const llm = llmStub(JSON.stringify(facts))

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractor as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(extractor.extract).toHaveBeenCalledWith(`raw/${buildingId}/doc.docx`, 'Описание объекта.docx')

    // Тип и форма записи — те же, что у страниц паспорта: сборка датасета читает именно их.
    expect(h.extractions.rows[0]).toMatchObject({
      assetId,
      buildingId,
      type: 'passport_extraction',
      payload: facts.facts,
      confidence: 0.8,
      promptVersion: promptVersionForStage('text'),
      reviewStatus: 'pending_review',
      findings: null
    })

    expect(h.jobs.rows[0]).toMatchObject({
      stage: 'text',
      status: 'completed',
      llmLogS3Key: 'llm-logs/2026-08-15/text/log.json'
    })

    // Текст документа уходит в запрос как обычное текстовое сообщение, без картинок.
    const messages = llm.chat.mock.calls[0][0]

    expect(messages[0].role).toBe('system')
    expect(messages[1].content).toContain('Здание пятиэтажное')
  })

  test('a long document is read in chunks and the results are merged', async () => {
    const line = 'Здание пятиэтажное, наружные стены крупнопанельные железобетонные толщиной 300 мм.'
    const text = Array.from({ length: Math.ceil((CHUNK_CHARS * 2) / line.length) }, () => line).join('\n')
    const h = harness()
    const llm = llmStub(
      JSON.stringify({ facts: { 'building.floors': { value: 5, confidence: 0.8, quote: 'пятиэтажное' } }, conflicts: [] }),
      JSON.stringify({
        facts: { 'materials.walls': { value: 'крупнопанельные', confidence: 0.7, quote: 'стены крупнопанельные' } },
        conflicts: []
      }),
      JSON.stringify({ facts: {}, conflicts: [] })
    )

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub(text) as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(llm.chat.mock.calls.length).toBeGreaterThan(1)
    expect(Object.keys(h.extractions.rows[0].payload).sort()).toEqual(['building.floors', 'materials.walls'])
    expect(h.extractions.rows[0].confidence).toBe(0.7)
  })

  test('a contradiction inside the document is kept out of the dataset and reported', async () => {
    const h = harness()
    const llm = llmStub(
      JSON.stringify({
        facts: {},
        conflicts: [
          {
            path: 'building.year_built',
            variants: [
              { value: '1967', quote: 'год постройки — 1967' },
              { value: '1971', quote: 'жилой дом 1971 года постройки' }
            ]
          }
        ]
      })
    )

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub('год постройки — 1967 ... жилой дом 1971 года постройки') as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(h.extractions.rows[0].payload).toEqual({})
    expect(h.extractions.rows[0].findings).toEqual([
      expect.objectContaining({ path: 'building.year_built', severity: 'warn' })
    ])
  })

  test('a fact whose quote is not in the document does not reach the dataset', async () => {
    const h = harness()
    const llm = llmStub(
      JSON.stringify({
        facts: {
          'building.floors': { value: 5, confidence: 0.8, quote: 'Здание пятиэтажное' },
          'building.height': { value: 16.5, confidence: 0.9, quote: 'высота ... 16,5 м' }
        },
        conflicts: []
      })
    )

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub(source) as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(Object.keys(h.extractions.rows[0].payload)).toEqual(['building.floors'])
    expect(h.extractions.rows[0].findings).toEqual([
      expect.objectContaining({ path: 'building.height', severity: 'warn' })
    ])
  })

  test('a truncated document is flagged for the reviewer', async () => {
    const h = harness()
    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub(source, true) as never,
      llmStub(JSON.stringify(facts)) as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(h.extractions.rows[0].findings).toEqual([
      expect.objectContaining({ severity: 'warn', issue: expect.stringContaining('длиннее предела разбора') })
    ])
  })

  test('a scanned pdf is queued for rasterization instead of being read as text', async () => {
    const h = harness()
    const llm = llmStub('{}')
    const extractor = extractorStub('', false, { pages: 37, charsPerPage: 0 })

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractor as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(llm.chat).not.toHaveBeenCalled()
    expect(h.extractions.rows).toHaveLength(0)
    expect(h.pagesQueue.add).toHaveBeenCalledTimes(1)
    expect((h.pagesQueue.add as jest.Mock).mock.calls[0][2].jobId).toBe(
      buildJobId(assetId, 'pages', promptVersionForStage('pages'))
    )

    // Скан — не отказ конвейера: стадия отработала и передала документ дальше.
    expect(h.jobs.rows[0]).toMatchObject({ stage: 'text', status: 'completed' })
  })

  test('a pdf whose text layer holds nothing but stamps is rasterized too', async () => {
    const h = harness()
    const llm = llmStub('{}')
    // Замер на настоящих сканах: штамп DocuSign даёт 59 символов на страницу и ничего больше.
    const extractor = extractorStub('Docusign Envelope ID: 55C18DF3', false, { pages: 12, charsPerPage: 59 })

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractor as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(llm.chat).not.toHaveBeenCalled()
    expect(h.pagesQueue.add).toHaveBeenCalledTimes(1)
  })

  test('a pdf with a real text layer keeps going through the text branch', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify(facts))

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub(source, false, { pages: 6, charsPerPage: 2521 }) as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await processor.process(bullJob())

    expect(h.pagesQueue.add).not.toHaveBeenCalled()
    expect(llm.chat).toHaveBeenCalledTimes(1)
    expect(h.extractions.rows[0]).toMatchObject({ type: 'passport_extraction', payload: facts.facts })
  })

  test('a document without a text layer fails the job for good instead of asking the model', async () => {
    const h = harness()
    const llm = llmStub('{}')

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub('   \n  ') as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)

    expect(llm.chat).not.toHaveBeenCalled()
    expect(h.jobs.rows[0].status).toBe('failed')
    expect(h.jobs.rows[0].error).toContain('no extractable text layer')
  })

  test('an answer that invents a dataset path is rejected by the schema', async () => {
    const h = harness()
    const llm = llmStub(
      JSON.stringify({ facts: { 'building.roofing': { value: 'шифер', confidence: 0.9, quote: 'кровля шиферная' } }, conflicts: [] })
    )

    const processor = new TextProcessor(
      h.runner,
      h.assets as never,
      h.extractions as never,
      extractorStub('кровля шиферная') as never,
      llm as never,
      h.prompts,
      h.pagesQueue as never
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)
    expect(h.extractions.rows).toHaveLength(0)
  })
})
