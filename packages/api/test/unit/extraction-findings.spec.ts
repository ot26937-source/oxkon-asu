import type { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import { activeFindings, obsoleteFindings, upsertExtraction } from '../../src/modules/ingest/extraction.store'
import type { ExtractionInput } from '../../src/modules/ingest/extraction.store'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af001'
const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af002'

const criticFinding = {
  path: 'constructions[0].defects[0]',
  issue: 'дефект не соответствует категории',
  severity: 'error',
  source: 'dataset-critic'
}

function repositoryStub(seed: Partial<ExtractionResultEntity>[] = []) {
  const rows = [...seed] as ExtractionResultEntity[]

  return {
    rows,
    findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
      rows.find(row => Object.entries(where).every(([key, value]) => (row as never)[key] === value)) ?? null
    ),
    create: jest.fn((data: Partial<ExtractionResultEntity>) => ({ ...data }) as ExtractionResultEntity),
    save: jest.fn(async (entity: ExtractionResultEntity) => {
      if (!rows.includes(entity)) {
        rows.push(entity)
      }

      return entity
    })
  }
}

function input(overrides: Partial<ExtractionInput> = {}): ExtractionInput {
  return {
    assetId,
    buildingId,
    type: 'defect_extraction',
    payload: { element_key: 'facade_walls', defects: [] },
    confidence: 0.6,
    schemaVersion: '1.0.0',
    promptVersion: '1.0.0',
    ...overrides
  }
}

function row(findings: Record<string, unknown>[] | null): Partial<ExtractionResultEntity> {
  return { id: 'row-1', assetId, buildingId, type: 'defect_extraction', reviewStatus: 'pending_review', findings }
}

describe('Extraction findings', () => {
  test('a repeated stage run rewrites its own findings and keeps the foreign ones', async () => {
    const stageFinding = { path: 'object.address', issue: 'чужой адрес', severity: 'error' }
    const fresh = { path: 'object.address', issue: 'адрес не читается', severity: 'warning' }
    const repository = repositoryStub([row([criticFinding, stageFinding])])

    expect((await upsertExtraction(repository as never, input({ findings: [fresh] }))).findings).toEqual([
      criticFinding,
      fresh
    ])
  })

  test('a stage run without findings does not wipe the blocking finding of the critic', async () => {
    const repository = repositoryStub([row([criticFinding])])

    // Иначе перезапуск стадии снимал бы блокировку accept, поставленную критиком.
    expect((await upsertExtraction(repository as never, input())).findings).toEqual([criticFinding])
  })

  test('a stage run drops its own stale finding when the new answer has none', async () => {
    const repository = repositoryStub([row([{ path: 'object.address', issue: 'чужой адрес', severity: 'error' }])])

    expect((await upsertExtraction(repository as never, input())).findings).toBeNull()
  })

  test('obsolete findings stay in the history but stop being active', () => {
    const obsoleted = obsoleteFindings([criticFinding])

    expect(obsoleted).toEqual([{ ...criticFinding, obsoletedAt: expect.any(String) }])
    expect(activeFindings(obsoleted)).toEqual([])
    expect(activeFindings([criticFinding])).toEqual([criticFinding])
    expect(obsoleteFindings(null)).toBeNull()

    // Повторная пометка не переписывает момент, когда замечание устарело.
    expect(obsoleteFindings(obsoleted)).toEqual(obsoleted)
  })
})
