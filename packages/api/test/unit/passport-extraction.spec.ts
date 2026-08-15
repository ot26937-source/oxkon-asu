import { UnrecoverableError } from 'bullmq'
import type { Job } from 'bullmq'
import { FindOperator } from 'typeorm'

import { PromptRegistry } from '../../src/common/llm/prompt.registry'
import { assembleDataset } from '../../src/modules/dataset/dataset.assembler'
import type { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import type { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestJobRunner } from '../../src/modules/ingest/ingest-job.runner'
import { CRITIC_PROMPT, STAGE_PROMPT } from '../../src/modules/ingest/ingest.constants'
import { PassportProcessor } from '../../src/modules/ingest/processors/passport.processor'
import type { StageJobData } from '../../src/modules/ingest/queue.options'
import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af101'
const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af102'

const address = 'Луганская Народная Республика, г. Лисичанск, ул. Героев Сталинграда, д. 10'

const page = {
  address_mismatch: false,
  'object.address': { value: address, confidence: 0.95, page: 1, quote: 'Адрес: ЛНР, г. Лисичанск, ул. Героев Сталинграда, д. 10' },
  'building.passport_date': { value: '2025-02-28', confidence: 0.8, page: 1, quote: 'Дата составления 28.02.2025' },
  'building.floors': { value: 4, confidence: 0.9, page: 1, quote: 'Число этажей — 4' },
  'building.responsibility': { value: 'II', confidence: 0.6, page: 1, quote: 'Уровень ответственности II' },
  'climate.snow_load': { value: { kpa: 1.5, kgf_m2: 150 }, confidence: 0.7, page: 1, quote: 'Снеговая нагрузка 150 кг/м2' },
  // Строка паспорта пустая — значение не читается и в payload попасть не должно.
  'building.volume': { value: null, confidence: 0, page: 1, quote: null }
}

function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (value instanceof FindOperator) {
      return value.type === 'not' ? row[key] !== value.value : (value.value as unknown[]).includes(row[key])
    }

    return row[key] === value
  })
}

function repositoryStub<T extends { id?: string }>(seed: T[] = []) {
  const rows: T[] = [...seed]

  return {
    rows,
    find: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
      rows.filter(row => matches(row as Record<string, unknown>, where))
    ),
    findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
      rows.find(row => matches(row as Record<string, unknown>, where)) ?? null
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

function asset(overrides: Partial<MediaAssetEntity> = {}): MediaAssetEntity {
  return {
    id: assetId,
    buildingId,
    originalName: 'passport-01.jpg',
    folderPath: 'Объект/Паспорт',
    s3KeyWork: `work/${buildingId}/abc.jpg`,
    s3KeyRaw: `raw/${buildingId}/abc.jpg`,
    semanticType: 'passport_doc_page',
    ...overrides
  } as MediaAssetEntity
}

function bullJob(attemptsMade = 0, attempts = 3): Job<StageJobData> {
  return { data: { assetId }, attemptsMade, opts: { attempts } } as Job<StageJobData>
}

type DialogMessage = { role: string; content: unknown }

function llmStub(...contents: string[]) {
  return {
    chat: jest.fn(async (_messages: DialogMessage[], _meta: unknown) => ({
      content: contents.length > 1 ? (contents.shift() as string) : contents[0],
      logS3Key: 'llm-logs/2026-08-14/passport/log.json'
    }))
  }
}

function harness(extractionSeed: Partial<ExtractionResultEntity>[] = []) {
  const jobs = repositoryStub<IngestJobEntity>()

  return {
    jobs,
    assets: repositoryStub<MediaAssetEntity>([asset()]),
    extractions: repositoryStub<ExtractionResultEntity>(extractionSeed as ExtractionResultEntity[]),
    runner: new IngestJobRunner(jobs as never),
    storage: { getBuffer: jest.fn(async () => Buffer.from('page-bytes')) },
    prompts: new PromptRegistry()
  }
}

function processorOf(h: ReturnType<typeof harness>, llm: { chat: jest.Mock }) {
  return new PassportProcessor(
    h.runner,
    h.assets as never,
    h.extractions as never,
    h.storage as never,
    llm as never,
    h.prompts
  )
}

describe('Passport extraction stage', () => {
  test('stores read rows with quotes and drops the ones without a value', async () => {
    const h = harness()
    const llm = llmStub(JSON.stringify(page))

    await processorOf(h, llm).process(bullJob())

    expect(h.extractions.rows).toHaveLength(1)

    const extraction = h.extractions.rows[0]

    expect(extraction).toMatchObject({
      assetId,
      buildingId,
      type: 'passport_extraction',
      schemaVersion: '1.0.0',
      promptVersion: STAGE_PROMPT.passport.version,
      reviewStatus: 'pending_review',
      // Уверенность записи — по самому сомнительному прочитанному полю.
      confidence: 0.6,
      findings: null
    })

    // Ключи payload — пути датасета; ненайденное значение и флаг false не хранятся.
    expect(Object.keys(extraction.payload).sort()).toEqual([
      'building.floors',
      'building.passport_date',
      'building.responsibility',
      'climate.snow_load',
      'object.address'
    ])

    expect(extraction.payload['object.address']).toEqual(page['object.address'])
    // Даты — ISO, нагрузки — в обеих единицах (кПа и кгс/м²).
    expect(extraction.payload['building.passport_date']).toMatchObject({ value: '2025-02-28' })
    expect(extraction.payload['climate.snow_load']).toMatchObject({ value: { kpa: 1.5, kgf_m2: 150 } })

    expect(h.jobs.rows[0]).toMatchObject({
      stage: 'passport',
      status: 'completed',
      pipelineVersion: '1.0.0',
      promptVersion: STAGE_PROMPT.passport.version,
      llmLogS3Key: 'llm-logs/2026-08-14/passport/log.json'
    })

    // Номенклатура строк паспорта уезжает в запрос закрытым списком, картинка — отдельной частью.
    const [messages] = llm.chat.mock.calls[0]
    const parts = messages[1].content as Array<Record<string, unknown>>

    expect(messages[0].content).toContain(`passport-extractor ${STAGE_PROMPT.passport.version}`)
    expect(JSON.stringify(parts[0])).toContain('\\"path\\": \\"object.address\\"')
    expect(JSON.stringify(parts[0])).toContain('\\"known_address\\": null')
    expect(parts[1]).toMatchObject({ type: 'image_url' })
  })

  test('a page that is not a passport yields the flag and no fields', async () => {
    const h = harness()

    await processorOf(h, llmStub(JSON.stringify({ not_a_passport: true }))).process(bullJob())

    expect(h.extractions.rows[0]).toMatchObject({
      type: 'passport_extraction',
      payload: { not_a_passport: true },
      confidence: null,
      reviewStatus: 'pending_review'
    })
    expect(h.jobs.rows[0].status).toBe('completed')
  })

  test('an address from another building is compared with the earlier pages and blocks a one-click accept', async () => {
    const h = harness([
      {
        id: 'earlier-page',
        assetId: 'другая-страница',
        buildingId,
        type: 'passport_extraction',
        payload: { 'object.address': { value: address, confidence: 0.9, page: 1, quote: 'Адрес: …' } },
        reviewedPayload: null
      }
    ])

    const llm = llmStub(
      JSON.stringify({
        address_mismatch: true,
        'object.address': {
          value: 'г. Северодонецк, ул. Донецкая, д. 4',
          confidence: 0.8,
          page: 2,
          quote: 'Адрес: г. Северодонецк, ул. Донецкая, д. 4'
        }
      })
    )

    await processorOf(h, llm).process(bullJob())

    const [messages] = llm.chat.mock.calls[0]

    expect(JSON.stringify((messages[1].content as Array<Record<string, unknown>>)[0])).toContain(address)

    const extraction = h.extractions.rows[1]

    expect(extraction.payload).toMatchObject({ address_mismatch: true })
    // severity=error — та же механика блокировки accept, что и у замечаний критика.
    expect(extraction.findings).toEqual([
      {
        path: 'object.address',
        issue: expect.stringContaining(address),
        severity: 'error',
        suggestion: expect.any(String)
      }
    ])
  })

  test('a value without a verbatim quote is rejected, retried once and then fails the job', async () => {
    const h = harness()
    const guess = JSON.stringify({
      'object.address': { value: 'г. Лисичанск, ул. Мира, д. 1', confidence: 0.9, page: 1, quote: null }
    })
    const llm = llmStub(guess, guess)

    await expect(processorOf(h, llm).process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)

    expect(llm.chat).toHaveBeenCalledTimes(2)
    expect(h.jobs.rows[0]).toMatchObject({ status: 'failed' })
    expect(h.jobs.rows[0].error).toContain('object.address')
    expect(h.extractions.rows).toHaveLength(0)
  })

  test('an invented dataset path is rejected by the schema', async () => {
    const h = harness()
    const invented = JSON.stringify({
      'building.magic_field': { value: 'выдумано', confidence: 0.9, page: 1, quote: 'ничего подобного' }
    })

    await expect(processorOf(h, llmStub(invented, invented)).process(bullJob())).rejects.toBeInstanceOf(
      UnrecoverableError
    )

    expect(h.jobs.rows[0].error).toContain('must NOT have additional properties')
    expect(h.extractions.rows).toHaveLength(0)
  })

  test('pages of one passport merge into a single dataset draft', async () => {
    const pages = [
      {
        id: 'p1',
        assetId: 'a1',
        buildingId,
        type: 'passport_extraction',
        payload: {
          'object.address': { value: address, confidence: 0.95, page: 1, quote: 'Адрес: …' },
          'building.floors': { value: 4, confidence: 0.9, page: 1, quote: 'Число этажей — 4' }
        },
        reviewedPayload: null,
        confidence: 0.9
      },
      {
        id: 'p2',
        assetId: 'a2',
        buildingId,
        type: 'passport_extraction',
        payload: {
          'materials.walls': { value: 'Кирпич керамический, 510 мм', confidence: 0.7, page: 2, quote: 'Стены — кирпич 510' },
          'climate.snow_load': { value: { kpa: 1.5, kgf_m2: 150 }, confidence: 0.7, page: 2, quote: '150 кг/м2' }
        },
        reviewedPayload: null,
        confidence: 0.7
      }
    ] as unknown as ExtractionResultEntity[]

    const { data, provenance } = assembleDataset(pages, [])

    expect(data).toEqual({
      object: { address },
      building: { floors: 4 },
      materials: { walls: 'Кирпич керамический, 510 мм' },
      climate: { snow_load: { kpa: 1.5, kgf_m2: 150 } }
    })
    expect(provenance['materials.walls']).toMatchObject({ method: 'llm', extractionId: 'p2', quote: 'Стены — кирпич 510' })
  })

  test('both prompts of this stage exist in prompts/ at the versions the pipeline pins', () => {
    const prompts = new PromptRegistry()

    expect(prompts.load(STAGE_PROMPT.passport.name, STAGE_PROMPT.passport.version).text).toContain(
      `passport-extractor ${STAGE_PROMPT.passport.version}`
    )
    expect(prompts.load(CRITIC_PROMPT.name, CRITIC_PROMPT.version).text).toContain(
      `dataset-critic ${CRITIC_PROMPT.version}`
    )
  })
})
