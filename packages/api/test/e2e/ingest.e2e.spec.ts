import { getQueueToken } from '@nestjs/bullmq'
import { ValidationPipe } from '@nestjs/common'
import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm'
import request from 'supertest'
import type { DataSourceOptions, Repository } from 'typeorm'
import { v7 as uuidv7 } from 'uuid'

import { LlmClient } from '../../src/common/llm/llm.client'
import { StorageService } from '../../src/common/storage/storage.service'
import { ObjectDatasetEntity } from '../../src/modules/dataset/entities/object-dataset.entity'
import { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestModule } from '../../src/modules/ingest/ingest.module'
import { QUEUE_BY_STAGE } from '../../src/modules/ingest/ingest.constants'
import { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

const buildingId = uuidv7()

const queueStub = () => ({ add: jest.fn(async () => undefined), close: jest.fn(async () => undefined) })

function assetRow(overrides: Partial<MediaAssetEntity>): Partial<MediaAssetEntity> {
  return {
    id: uuidv7(),
    buildingId,
    kind: 'photo',
    originalName: 'IMG.JPG',
    folderPath: 'Объект/Фото',
    sha256: uuidv7().replace(/-/g, '').padEnd(64, '0'),
    mime: 'image/jpeg',
    bytes: 1024,
    s3KeyRaw: `raw/${buildingId}/${uuidv7()}.jpg`,
    s3KeyWork: `work/${buildingId}/${uuidv7()}.jpg`,
    status: 'processed',
    ...overrides
  }
}

describe('Ingest e2e', () => {
  const queues = {
    preprocess: queueStub(),
    classify: queueStub(),
    extract: queueStub(),
    passport: queueStub(),
    frames: queueStub(),
    text: queueStub(),
    pages: queueStub()
  }

  let app: INestApplication
  let assets: Repository<MediaAssetEntity>
  let extractions: Repository<ExtractionResultEntity>
  let jobs: Repository<IngestJobEntity>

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
        IngestModule
      ]
    })
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.preprocess))
      .useValue(queues.preprocess)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.classify))
      .useValue(queues.classify)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.extract))
      .useValue(queues.extract)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.passport))
      .useValue(queues.passport)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.frames))
      .useValue(queues.frames)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.text))
      .useValue(queues.text)
      .overrideProvider(getQueueToken(QUEUE_BY_STAGE.pages))
      .useValue(queues.pages)
      .overrideProvider(StorageService)
      .useValue({ getBuffer: jest.fn() })
      .overrideProvider(LlmClient)
      .useValue({ chat: jest.fn() })
      .compile()

    app = moduleRef.createNestApplication()

    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }))
    app.setGlobalPrefix('api/v1')
    await app.init()

    assets = moduleRef.get(getRepositoryToken(MediaAssetEntity))
    extractions = moduleRef.get(getRepositoryToken(ExtractionResultEntity))
    jobs = moduleRef.get(getRepositoryToken(IngestJobEntity))
  })

  afterAll(async () => {
    await app.close()
  })

  test('queues each kind of file into its own branch, idempotently, and reports progress', async () => {
    const photo = await assets.save(assets.create(assetRow({ originalName: 'IMG_1.JPG' })))
    const passportPage = await assets.save(assets.create(assetRow({ originalName: 'IMG_2.JPG', kind: 'passport_page' })))

    // Текстовый файл рабочей копии не имеет, но идёт своей веткой — в стадию text.
    const document = await assets.save(
      assets.create(
        assetRow({ originalName: 'описание.txt', kind: 'document', mime: 'text/plain', s3KeyWork: null, status: 'registered' })
      )
    )

    // Видео рабочей копии тоже не имеет: его ветка — нарезка кадров.
    const video = await assets.save(
      assets.create(
        assetRow({ originalName: 'VID_0007.MP4', kind: 'video', mime: 'video/mp4', s3KeyWork: null, status: 'registered' })
      )
    )

    const httpServer = app.getHttpServer()

    const first = await request(httpServer).post(`/api/v1/objects/${buildingId}/ingest`).send({}).expect(202)

    expect(first.body).toHaveLength(4)
    expect(first.body.map((job: Record<string, unknown>) => job.assetId).sort()).toEqual(
      [photo.id, passportPage.id, document.id, video.id].sort()
    )
    expect(first.body.find((job: Record<string, unknown>) => job.assetId === document.id)).toMatchObject({
      stage: 'text',
      status: 'queued'
    })
    expect(first.body.find((job: Record<string, unknown>) => job.assetId === video.id)).toMatchObject({
      stage: 'frames',
      status: 'queued'
    })
    expect(queues.text.add).toHaveBeenCalledTimes(1)
    expect(queues.frames.add).toHaveBeenCalledTimes(1)
    expect(first.body[0]).toMatchObject({
      stage: 'preprocess',
      status: 'queued',
      attempts: 0,
      pipelineVersion: '1.0.0',
      promptVersion: 'none'
    })

    expect(queues.preprocess.add).toHaveBeenCalledTimes(2)
    expect(queues.preprocess.add.mock.calls.map((call: unknown[]) => (call[2] as { jobId: string }).jobId)).toEqual([
      `${photo.id}|preprocess|1.0.0|none`,
      `${passportPage.id}|preprocess|1.0.0|none`
    ])

    // Повторная постановка не создаёт вторых строк и переиспользует тот же jobId.
    const second = await request(httpServer).post(`/api/v1/objects/${buildingId}/ingest`).send({}).expect(202)

    expect(second.body.map((job: Record<string, unknown>) => job.id)).toEqual(
      first.body.map((job: Record<string, unknown>) => job.id)
    )
    expect(queues.preprocess.add).toHaveBeenCalledTimes(4)
    expect(new Set(queues.preprocess.add.mock.calls.map((call: unknown[]) => (call[2] as { jobId: string }).jobId)).size).toBe(2)

    // Отдельная джоба и сводка по стадиям для поллинга UI.
    const jobRes = await request(httpServer).get(`/api/v1/ingest/jobs/${first.body[0].id}`).expect(200)

    expect(jobRes.body).toMatchObject({ id: first.body[0].id, stage: 'preprocess', status: 'queued' })

    const summary = await request(httpServer).get(`/api/v1/objects/${buildingId}/ingest/summary`).expect(200)

    expect(summary.body).toEqual({
      assets: 4,
      stages: [
        { stage: 'preprocess', queued: 2, running: 0, completed: 0, failed: 0 },
        { stage: 'classify', queued: 0, running: 0, completed: 0, failed: 0 },
        { stage: 'extract', queued: 0, running: 0, completed: 0, failed: 0 },
        { stage: 'passport', queued: 0, running: 0, completed: 0, failed: 0 },
        { stage: 'frames', queued: 1, running: 0, completed: 0, failed: 0 },
        { stage: 'text', queued: 1, running: 0, completed: 0, failed: 0 },
        { stage: 'pages', queued: 0, running: 0, completed: 0, failed: 0 }
      ]
    })

    await request(httpServer).get(`/api/v1/ingest/jobs/${uuidv7()}`).expect(404)
  })

  test('resumes from the first unfinished stage and skips work already done', async () => {
    const ownBuilding = uuidv7()
    const asset = await assets.save(
      assets.create(
        assetRow({ buildingId: ownBuilding, originalName: 'IMG_4.JPG', semanticType: 'defect_photo' })
      )
    )

    const complete = async (stage: 'preprocess' | 'classify' | 'extract', promptVersion: string) => {
      const key = { assetId: asset.id, stage, pipelineVersion: '1.0.0', promptVersion }
      const existing = await jobs.findOne({ where: key })

      await jobs.save(existing ? Object.assign(existing, { status: 'completed' as const }) : jobs.create({ ...key, status: 'completed', attempts: 1 }))
    }

    await complete('preprocess', 'none')
    await complete('classify', '1.0.0')

    const httpServer = app.getHttpServer()
    const body = { assetIds: [asset.id] }

    jest.clearAllMocks()

    // Джобы в Redis живут недолго: возобновляемся по строкам ingest_jobs, а не по памяти очереди.
    const resumed = await request(httpServer).post(`/api/v1/objects/${ownBuilding}/ingest`).send(body).expect(202)

    expect(resumed.body).toHaveLength(1)
    expect(resumed.body[0]).toMatchObject({ stage: 'extract', assetId: asset.id })
    expect(queues.extract.add).toHaveBeenCalledTimes(1)
    expect(queues.preprocess.add).not.toHaveBeenCalled()
    expect(queues.classify.add).not.toHaveBeenCalled()

    await complete('extract', '1.0.0')
    jest.clearAllMocks()

    // Всё пройдено — повтор не должен заново оплачивать вызовы LLM.
    const done = await request(httpServer).post(`/api/v1/objects/${ownBuilding}/ingest`).send(body).expect(202)

    expect(done.body).toEqual([])
    expect(queues.preprocess.add).not.toHaveBeenCalled()
    expect(queues.classify.add).not.toHaveBeenCalled()
    expect(queues.extract.add).not.toHaveBeenCalled()

    jest.clearAllMocks()

    // Явный force — осознанная переобработка с первой стадии.
    const forced = await request(httpServer)
      .post(`/api/v1/objects/${ownBuilding}/ingest`)
      .send({ ...body, force: true })
      .expect(202)

    expect(forced.body).toHaveLength(1)
    expect(forced.body[0]).toMatchObject({ stage: 'preprocess' })
    expect(queues.preprocess.add).toHaveBeenCalledTimes(1)
  })

  test('keeps a reviewed extraction when the pipeline runs again', async () => {
    const ownBuilding = uuidv7()
    const asset = await assets.save(assets.create(assetRow({ buildingId: ownBuilding, originalName: 'IMG_5.JPG' })))

    const reviewed = await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId: ownBuilding,
        type: 'defect_extraction',
        payload: { element_key: 'facade_walls', caption: 'Проверено инженером', not_visible: false, defects: [] },
        confidence: 0.9,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted',
        findings: [{ note: 'категория подтверждена' }]
      })
    )

    const { upsertExtraction } = await import('../../src/modules/ingest/extraction.store')

    const result = await upsertExtraction(extractions, {
      assetId: asset.id,
      buildingId: ownBuilding,
      type: 'defect_extraction',
      payload: { element_key: 'roof_covering', caption: 'Новый ответ LLM', not_visible: false, defects: [] },
      confidence: 0.1,
      schemaVersion: '1.0.0',
      promptVersion: '1.0.0'
    })

    expect(result.id).toBe(reviewed.id)
    expect(result.reviewStatus).toBe('accepted')
    expect(result.payload).toMatchObject({ caption: 'Проверено инженером' })
    expect(result.findings).toEqual([{ note: 'категория подтверждена' }])

    // Непроверенная запись по-прежнему перезаписывается свежим ответом.
    const pending = await upsertExtraction(extractions, {
      assetId: asset.id,
      buildingId: ownBuilding,
      type: 'media_classification',
      payload: { type: 'general_view', element_key: null, quality: 'ok', reason: 'общий вид' },
      confidence: null,
      schemaVersion: '1.0.0',
      promptVersion: '1.0.0'
    })

    expect(pending.reviewStatus).toBe('pending_review')
    expect(pending.payload).toMatchObject({ type: 'general_view' })
  })

  test('serves extraction results filtered by review status', async () => {
    const asset = await assets.save(assets.create(assetRow({ originalName: 'IMG_3.JPG' })))

    await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId,
        type: 'defect_extraction',
        payload: { element_key: 'facade_walls', caption: 'Трещина', not_visible: false, defects: [] },
        confidence: 0.75,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'pending_review'
      })
    )

    await extractions.save(
      extractions.create({
        assetId: asset.id,
        buildingId,
        type: 'media_classification',
        payload: { type: 'defect_photo', element_key: 'facade_walls', quality: 'ok', reason: 'трещина' },
        confidence: null,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted'
      })
    )

    const httpServer = app.getHttpServer()

    const pending = await request(httpServer)
      .get(`/api/v1/objects/${buildingId}/extractions?status=pending_review`)
      .expect(200)

    expect(pending.body).toHaveLength(1)
    expect(pending.body[0]).toMatchObject({ type: 'defect_extraction', confidence: 0.75, reviewStatus: 'pending_review' })

    const classifications = await request(httpServer)
      .get(`/api/v1/objects/${buildingId}/extractions?type=media_classification`)
      .expect(200)

    expect(classifications.body).toHaveLength(1)
    expect(classifications.body[0].confidence).toBeNull()

    expect(await request(httpServer).get(`/api/v1/objects/${buildingId}/extractions`).expect(200)).toHaveProperty(
      'body.length',
      2
    )
  })
})
