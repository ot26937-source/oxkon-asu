import { getQueueToken } from '@nestjs/bullmq'
import { ConflictException, ValidationPipe } from '@nestjs/common'
import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm'
import request from 'supertest'
import type { DataSourceOptions, Repository } from 'typeorm'
import { v7 as uuidv7 } from 'uuid'

import { LlmClient } from '../../src/common/llm/llm.client'
import { StorageService } from '../../src/common/storage/storage.service'
import { DatasetModule } from '../../src/modules/dataset/dataset.module'
import { DatasetService } from '../../src/modules/dataset/dataset.service'
import { DocRenderClient } from '../../src/modules/dataset/doc-render.client'
import { ObjectDatasetEntity } from '../../src/modules/dataset/entities/object-dataset.entity'
import { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestModule } from '../../src/modules/ingest/ingest.module'
import { QUEUE_BY_STAGE } from '../../src/modules/ingest/ingest.constants'
import { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

const engineerId = uuidv7()

const queueStub = () => ({ add: jest.fn(async () => undefined), close: jest.fn(async () => undefined) })

const docRender = { validate: jest.fn() }

function assetRow(buildingId: string, overrides: Partial<MediaAssetEntity> = {}): Partial<MediaAssetEntity> {
  return {
    id: uuidv7(),
    buildingId,
    kind: 'photo',
    originalName: 'IMG.JPG',
    sha256: uuidv7().replace(/-/g, '').padEnd(64, '0'),
    mime: 'image/jpeg',
    bytes: 1024,
    s3KeyRaw: `raw/${buildingId}/${uuidv7()}.jpg`,
    s3KeyWork: `work/${buildingId}/${uuidv7()}.jpg`,
    status: 'processed',
    ...overrides
  }
}

describe('Dataset e2e', () => {
  const queues = {
    preprocess: queueStub(),
    classify: queueStub(),
    extract: queueStub()
  }

  let app: INestApplication
  let assets: Repository<MediaAssetEntity>
  let extractions: Repository<ExtractionResultEntity>
  let datasets: Repository<ObjectDatasetEntity>
  let datasetService: DatasetService

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: async () =>
            ({
              type: 'postgres',
              synchronize: true,
              entities: [MediaAssetEntity, IngestJobEntity, ExtractionResultEntity, ObjectDatasetEntity]
            }) as DataSourceOptions,
          dataSourceFactory: async (options?: DataSourceOptions) => {
            if (!options) {
              throw new Error('TypeORM options are required')
            }

            return (await createPgMemTypeOrmDataSource(options)).dataSource
          }
        }),
        IngestModule,
        DatasetModule
      ]
    })
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.preprocess))
      .useValue(queues.preprocess)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.classify))
      .useValue(queues.classify)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.extract))
      .useValue(queues.extract)
      .overrideProvider(StorageService)
      .useValue({ getBuffer: jest.fn() })
      .overrideProvider(LlmClient)
      .useValue({ chat: jest.fn() })
      .overrideProvider(DocRenderClient)
      .useValue(docRender)
      .compile()

    app = moduleRef.createNestApplication()

    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }))
    app.setGlobalPrefix('api/v1')
    await app.init()

    assets = moduleRef.get(getRepositoryToken(MediaAssetEntity))
    extractions = moduleRef.get(getRepositoryToken(ExtractionResultEntity))
    datasets = moduleRef.get(getRepositoryToken(ObjectDatasetEntity))
    datasetService = moduleRef.get(DatasetService)
  })

  afterAll(async () => {
    await app.close()
  })

  test('manual edits produce insert-only versions and never touch an approved one', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()
    const url = `/api/v1/objects/${buildingId}/dataset`

    const first = await request(httpServer)
      .patch(url)
      .set('x-user-id', engineerId)
      .send({ object: { address: 'ул. Героев Сталинграда, д. 10', full_name: 'МКД' }, building: { floors: 4 } })
      .expect(200)

    expect(first.body).toMatchObject({ version: 1, status: 'draft', basedOnVersion: null, createdBy: engineerId })
    expect(first.body.provenance['object.address']).toEqual({ method: 'manual', reviewedBy: engineerId })

    // Правка = новая версия; удаление ключа — значением null.
    const second = await request(httpServer)
      .patch(url)
      .set('x-user-id', engineerId)
      .send({ object: { address: 'ул. Маресьева, д. 1', full_name: null } })
      .expect(200)

    expect(second.body).toMatchObject({ version: 2, status: 'draft', basedOnVersion: 1 })
    expect(second.body.data).toEqual({ object: { address: 'ул. Маресьева, д. 1' }, building: { floors: 4 } })
    expect(second.body.provenance['object.full_name']).toBeUndefined()

    const v1 = await request(httpServer).get(`${url}?version=1`).expect(200)

    expect(v1.body.data.object).toEqual({ address: 'ул. Героев Сталинграда, д. 10', full_name: 'МКД' })

    docRender.validate.mockResolvedValueOnce({ ok: true, missing: [], errors: [] })

    const approved = await request(httpServer).post(`${url}/approve`).send({ version: 2 }).expect(200)

    expect(approved.body).toMatchObject({ version: 2, status: 'approved' })
    expect(docRender.validate).toHaveBeenCalledWith(second.body.data)

    // Утверждённая версия неизменна: следующая правка создаёт версию 3.
    const third = await request(httpServer).patch(url).send({ building: { floors: 5 } }).expect(200)

    expect(third.body).toMatchObject({ version: 3, status: 'draft', basedOnVersion: 2, createdBy: null })

    const stored = await datasets.findOneOrFail({ where: { buildingId, version: 2 } })

    expect(stored.status).toBe('approved')
    expect(stored.data).toEqual({ object: { address: 'ул. Маресьева, д. 1' }, building: { floors: 4 } })

    const versions = await request(httpServer).get(`${url}/versions`).expect(200)

    expect(versions.body).toEqual([
      { version: 1, status: 'draft', createdAt: expect.any(String), createdBy: engineerId, basedOnVersion: null },
      { version: 2, status: 'approved', createdAt: expect.any(String), createdBy: engineerId, basedOnVersion: 1 },
      { version: 3, status: 'draft', createdAt: expect.any(String), createdBy: null, basedOnVersion: 2 }
    ])

    // Последняя версия отдаётся без параметра.
    expect(await request(httpServer).get(url).expect(200)).toHaveProperty('body.version', 3)
  })

  test('concurrent patches queue up: no 500 on the version index and no edit lost', async () => {
    const buildingId = uuidv7()

    await datasetService.patch(buildingId, { object: { address: 'ул. Маресьева, д. 1' } }, engineerId)

    // Все три читают одну и ту же последнюю версию до того, как хоть одна запишется.
    const results = await Promise.all([
      datasetService.patch(buildingId, { building: { floors: 5 } }, engineerId),
      datasetService.patch(buildingId, { building: { height: 12.5 } }, engineerId),
      datasetService.patch(buildingId, { object: { type_name: 'МКД' } }, engineerId)
    ])

    expect(results.map(dataset => dataset.version).sort((left, right) => left - right)).toEqual([2, 3, 4])

    const latest = await datasetService.find(buildingId)

    expect(latest.version).toBe(4)
    expect(latest.data).toEqual({
      object: { address: 'ул. Маресьева, д. 1', type_name: 'МКД' },
      building: { floors: 5, height: 12.5 }
    })
    expect(await datasets.count({ where: { buildingId } })).toBe(4)
  })

  test('a version number that stays taken answers 409, never 500', async () => {
    const buildingId = uuidv7()
    const violation = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' })
    const save = jest.spyOn(datasets, 'save').mockRejectedValue(violation)

    try {
      await expect(datasetService.patch(buildingId, { building: { floors: 5 } }, engineerId)).rejects.toBeInstanceOf(
        ConflictException
      )
      expect(save.mock.calls.length).toBeGreaterThan(1)
    } finally {
      save.mockRestore()
    }
  })

  test('approve refuses a dataset that does not pass doc-render validation', async () => {
    const buildingId = uuidv7()
    const url = `/api/v1/objects/${buildingId}/dataset`
    const httpServer = app.getHttpServer()

    await request(httpServer).patch(url).send({ object: { address: 'ул. Маресьева, д. 1' } }).expect(200)

    const report = { ok: false, missing: ['doc.object_code', 'constructions'], errors: ['<корень>: …'] }

    docRender.validate.mockResolvedValueOnce(report)

    const refused = await request(httpServer).post(`${url}/approve`).send({ version: 1 }).expect(422)

    // Отчёт doc-render отдаётся как есть.
    expect(refused.body).toEqual(report)
    expect((await datasets.findOneOrFail({ where: { buildingId, version: 1 } })).status).toBe('draft')

    await request(httpServer).post(`${url}/approve`).send({ version: 9 }).expect(404)
  })

  test('rebuild assembles reviewed extractions and keeps manual values', async () => {
    const buildingId = uuidv7()
    const url = `/api/v1/objects/${buildingId}/dataset`
    const httpServer = app.getHttpServer()

    const photo = await assets.save(assets.create(assetRow(buildingId)))
    const passportPage = await assets.save(assets.create(assetRow(buildingId, { kind: 'passport_page' })))

    await extractions.save(
      extractions.create({
        assetId: passportPage.id,
        buildingId,
        type: 'passport_extraction',
        payload: {
          'object.address': { value: 'адрес из паспорта', confidence: 0.9, quote: 'Адрес: …' },
          'building.year_built': { value: '1958 г.', confidence: 0.8 }
        },
        confidence: 0.85,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted',
        reviewedBy: engineerId
      })
    )

    await extractions.save(
      extractions.create({
        assetId: photo.id,
        buildingId,
        type: 'defect_extraction',
        payload: {
          element_key: 'blind_area',
          caption: 'Разрушение отмостки',
          not_visible: false,
          defects: [{ text: 'Разрушение асфальтобетонного покрытия', cause_hypothesis: 'atmospheric', confidence: 0.7 }]
        },
        confidence: 0.7,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted'
      })
    )

    // Непроверенное извлечение в датасет не попадает.
    const pending = await assets.save(assets.create(assetRow(buildingId)))

    await extractions.save(
      extractions.create({
        assetId: pending.id,
        buildingId,
        type: 'defect_extraction',
        payload: { element_key: 'stairs', caption: 'Скол ступени', not_visible: false, defects: [{ text: 'Скол' }] },
        confidence: 0.4,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'pending_review'
      })
    )

    await request(httpServer)
      .patch(url)
      .set('x-user-id', engineerId)
      .send({ object: { address: 'адрес, введённый инженером' } })
      .expect(200)

    const rebuilt = await request(httpServer).post(`${url}/rebuild`).set('x-user-id', engineerId).expect(201)

    expect(rebuilt.body).toMatchObject({ version: 2, status: 'draft', basedOnVersion: 1 })

    // Ручное значение переживает пересборку, значение LLM ложится рядом.
    expect(rebuilt.body.data.object.address).toBe('адрес, введённый инженером')
    expect(rebuilt.body.provenance['object.address']).toEqual({ method: 'manual', reviewedBy: engineerId })
    expect(rebuilt.body.data.building.year_built).toBe('1958 г.')
    expect(rebuilt.body.provenance['building.year_built']).toMatchObject({ method: 'llm', confidence: 0.8 })

    expect(rebuilt.body.data.constructions).toEqual([
      {
        key: 'blind_area',
        title: 'Отмостка',
        load_bearing: false,
        defects: [{ text: 'Разрушение асфальтобетонного покрытия', cause: 'atmospheric_impact' }],
        photo_ids: [1]
      }
    ])
    expect(rebuilt.body.data.photos).toEqual([
      { id: 1, asset_id: photo.id, caption: 'Разрушение отмостки', element_key: 'blind_area' }
    ])
  })

  test('two files disagreeing on one path leave the engineer a finding, not a silently chosen value', async () => {
    const buildingId = uuidv7()
    const url = `/api/v1/objects/${buildingId}/dataset`
    const httpServer = app.getHttpServer()

    const passportPage = await assets.save(
      assets.create(assetRow(buildingId, { kind: 'passport_page', originalName: 'passport.pdf' }))
    )
    const description = await assets.save(
      assets.create(assetRow(buildingId, { kind: 'document', originalName: 'opisanie.docx' }))
    )

    const factRow = (assetId: string, floors: number, quote: string) =>
      extractions.create({
        assetId,
        buildingId,
        type: 'passport_extraction',
        payload: { 'building.floors': { value: floors, confidence: 0.9, page: 1, quote } },
        confidence: 0.9,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted',
        reviewedBy: engineerId
      })

    const fromPassport = await extractions.save(factRow(passportPage.id, 2, 'Число этажей: 2'))
    const fromDocument = await extractions.save(factRow(description.id, 3, 'здание в три этажа'))

    const rebuilt = await request(httpServer).post(`${url}/rebuild`).set('x-user-id', engineerId).expect(201)

    // Победителя по createdAt нет: значения в датасете не осталось вовсе.
    expect(rebuilt.body.data.building).toBeUndefined()
    expect(rebuilt.body.provenance['building.floors']).toBeUndefined()

    const listed = await request(httpServer).get(`/api/v1/objects/${buildingId}/extractions`).expect(200)
    const findings = listed.body.flatMap((row: { findings: Record<string, unknown>[] | null }) => row.findings ?? [])

    // Оба источника помечены замечанием с обоими значениями, цитатами и именами файлов.
    expect(findings).toHaveLength(2)
    expect(findings[0]).toMatchObject({ path: 'building.floors', severity: 'warn', source: 'dataset-assembly' })
    expect(findings[0].issue).toContain('passport.pdf')
    expect(findings[0].issue).toContain('Число этажей: 2')
    expect(findings[0].issue).toContain('opisanie.docx')
    expect(findings[0].issue).toContain('здание в три этажа')
    expect(findings[1]).toEqual(findings[0])

    // Расхождение находят уже после приёма, поэтому обе записи возвращаются в очередь ревью:
    // иначе инженер о снятом значении не узнает — блокировка accept тут сработать не успевает.
    expect(listed.body.map((row: { reviewStatus: string }) => row.reviewStatus)).toEqual([
      'pending_review',
      'pending_review'
    ])

    await request(httpServer)
      .post(`/api/v1/extractions/${fromDocument.id}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'reject', comment: 'этажность взята из паспорта' })
      .expect(200)

    // Уцелевший источник инженер подтверждает заново — расхождения по нему больше нет.
    await request(httpServer)
      .post(`/api/v1/extractions/${fromPassport.id}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'accept' })
      .expect(200)

    const resolved = await request(httpServer).post(`${url}/rebuild`).set('x-user-id', engineerId).expect(201)

    // Расхождения больше нет: значение оставшегося источника ложится в датасет, замечание снято.
    expect(resolved.body.data.building.floors).toBe(2)
    expect(resolved.body.provenance['building.floors']).toMatchObject({ method: 'llm', extractionId: fromPassport.id })
    expect((await extractions.findOneOrFail({ where: { id: fromPassport.id } })).findings).toBeNull()
  })

  test('a manual value inside an llm value takes the attribution off the ancestor, rebuild included', async () => {
    const buildingId = uuidv7()
    const url = `/api/v1/objects/${buildingId}/dataset`
    const httpServer = app.getHttpServer()
    const quote = 'Снеговая нагрузка 150 кг/м2'

    const passportPage = await assets.save(assets.create(assetRow(buildingId, { kind: 'passport_page' })))

    await extractions.save(
      extractions.create({
        assetId: passportPage.id,
        buildingId,
        type: 'passport_extraction',
        payload: { 'climate.snow_load': { value: { kpa: 1.5, kgf_m2: 150 }, confidence: 0.7, quote } },
        confidence: 0.7,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted'
      })
    )

    const built = await request(httpServer).post(`${url}/rebuild`).expect(201)

    expect(built.body.provenance['climate.snow_load']).toMatchObject({ method: 'llm', quote })

    const patched = await request(httpServer)
      .patch(url)
      .set('x-user-id', engineerId)
      .send({ climate: { snow_load: { kpa: 1.2 } } })
      .expect(200)

    // Цитата модели не должна стоять под числом, которое ввёл человек.
    expect(patched.body.data.climate.snow_load).toEqual({ kpa: 1.2, kgf_m2: 150 })
    expect(patched.body.provenance['climate.snow_load']).toBeUndefined()
    expect(patched.body.provenance['climate.snow_load.kpa']).toEqual({ method: 'manual', reviewedBy: engineerId })
    // Соседнее значение осталось от модели — его происхождение переселилось на его собственный путь.
    expect(patched.body.provenance['climate.snow_load.kgf_m2']).toMatchObject({ method: 'llm', quote })

    const rebuilt = await request(httpServer).post(`${url}/rebuild`).expect(201)

    expect(rebuilt.body.data.climate.snow_load).toEqual({ kpa: 1.2, kgf_m2: 150 })
    expect(rebuilt.body.provenance['climate.snow_load']).toBeUndefined()
    expect(rebuilt.body.provenance['climate.snow_load.kpa']).toEqual({ method: 'manual', reviewedBy: engineerId })
    expect(rebuilt.body.provenance['climate.snow_load.kgf_m2']).toMatchObject({ method: 'llm', quote })
  })

  test('review accepts, edits and rejects extractions; an error finding blocks a one-click accept', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()
    const asset = await assets.save(assets.create(assetRow(buildingId)))

    const flagged = await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId,
        type: 'defect_extraction',
        payload: {
          element_key: 'facade_walls',
          caption: 'Трещина в стене',
          not_visible: false,
          defects: [{ text: 'Трещина раскрытием 40 мм' }]
        },
        confidence: 0.5,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'pending_review',
        findings: [{ path: 'defects[0].text', issue: 'раскрытие противоречит категории', severity: 'error' }]
      })
    )

    await request(httpServer)
      .post(`/api/v1/extractions/${flagged.id}/review`)
      .send({ action: 'accept' })
      .expect(422)

    expect((await extractions.findOneOrFail({ where: { id: flagged.id } })).reviewStatus).toBe('pending_review')

    const edited = await request(httpServer)
      .post(`/api/v1/extractions/${flagged.id}/review`)
      .set('x-user-id', engineerId)
      .send({
        action: 'edit',
        patch: { caption: 'Трещина в кладке наружной стены', defects: [{ text: 'Трещина раскрытием до 4 мм' }] },
        comment: 'раскрытие уточнено по замеру'
      })
      .expect(200)

    expect(edited.body).toMatchObject({ reviewStatus: 'edited', reviewedBy: engineerId, reviewComment: 'раскрытие уточнено по замеру' })

    // Исходный ответ LLM сохранён, правка лежит отдельно.
    expect(edited.body.payload.caption).toBe('Трещина в стене')
    expect(edited.body.reviewedPayload).toEqual({
      element_key: 'facade_walls',
      caption: 'Трещина в кладке наружной стены',
      not_visible: false,
      defects: [{ text: 'Трещина раскрытием до 4 мм' }]
    })

    await request(httpServer).post(`/api/v1/extractions/${flagged.id}/review`).send({ action: 'edit' }).expect(400)

    const clean = await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId,
        type: 'media_classification',
        payload: { type: 'defect_photo', element_key: 'facade_walls', quality: 'ok', reason: 'трещина' },
        confidence: null,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'pending_review'
      })
    )

    expect(
      (
        await request(httpServer)
          .post(`/api/v1/extractions/${clean.id}/review`)
          .send({ action: 'accept' })
          .expect(200)
      ).body
    ).toMatchObject({ reviewStatus: 'accepted', reviewedPayload: null })

    expect(
      (
        await request(httpServer)
          .post(`/api/v1/extractions/${clean.id}/review`)
          .send({ action: 'reject', comment: 'не тот объект' })
          .expect(200)
      ).body
    ).toMatchObject({ reviewStatus: 'rejected' })

    await request(httpServer).post(`/api/v1/extractions/${uuidv7()}/review`).send({ action: 'accept' }).expect(404)
  })

  test('an edit makes the findings obsolete, so accept after a conscious fix is possible again', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()
    const asset = await assets.save(assets.create(assetRow(buildingId)))
    const finding = { path: 'defects[0].text', issue: 'раскрытие противоречит категории', severity: 'error', source: 'dataset-critic' }

    const flagged = await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId,
        type: 'defect_extraction',
        payload: { element_key: 'facade_walls', caption: 'Трещина', not_visible: false, defects: [{ text: 'Трещина 40 мм' }] },
        confidence: 0.5,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'pending_review',
        findings: [finding]
      })
    )

    await request(httpServer).post(`/api/v1/extractions/${flagged.id}/review`).send({ action: 'accept' }).expect(422)

    const edited = await request(httpServer)
      .post(`/api/v1/extractions/${flagged.id}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'edit', patch: { defects: [{ text: 'Трещина раскрытием до 4 мм' }] } })
      .expect(200)

    // Замечание остаётся в истории ревью, но уже не описывает исправленные данные.
    expect(edited.body.findings).toEqual([{ ...finding, obsoletedAt: expect.any(String) }])

    const accepted = await request(httpServer)
      .post(`/api/v1/extractions/${flagged.id}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'accept' })
      .expect(200)

    expect(accepted.body).toMatchObject({ reviewStatus: 'accepted' })
    expect(accepted.body.reviewedPayload.defects).toEqual([{ text: 'Трещина раскрытием до 4 мм' }])

    // Отклонение обесценивает замечания так же: запись выброшена, критиковать больше нечего.
    const rejected = await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId,
        type: 'media_classification',
        payload: { type: 'defect_photo', element_key: 'facade_walls', quality: 'ok', reason: 'трещина' },
        confidence: null,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'pending_review',
        findings: [finding]
      })
    )

    const response = await request(httpServer)
      .post(`/api/v1/extractions/${rejected.id}/review`)
      .send({ action: 'reject', comment: 'не тот объект' })
      .expect(200)

    expect(response.body.findings).toEqual([{ ...finding, obsoletedAt: expect.any(String) }])
  })
})
