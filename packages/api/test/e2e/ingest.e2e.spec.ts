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
    extract: queueStub()
  }

  let app: INestApplication
  let assets: Repository<MediaAssetEntity>
  let extractions: Repository<ExtractionResultEntity>

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: async () =>
            ({
              type: 'postgres',
              synchronize: true,
              entities: [MediaAssetEntity, IngestJobEntity, ExtractionResultEntity]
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
  })

  afterAll(async () => {
    await app.close()
  })

  test('queues the pipeline for images only, idempotently, and reports progress', async () => {
    const photo = await assets.save(assets.create(assetRow({ originalName: 'IMG_1.JPG' })))
    const passportPage = await assets.save(assets.create(assetRow({ originalName: 'IMG_2.JPG', kind: 'passport_page' })))

    // Текстовый файл без рабочей копии в фото-конвейер не попадает.
    await assets.save(
      assets.create(
        assetRow({ originalName: 'описание.txt', kind: 'document', mime: 'text/plain', s3KeyWork: null, status: 'registered' })
      )
    )

    const httpServer = app.getHttpServer()

    const first = await request(httpServer).post(`/api/v1/objects/${buildingId}/ingest`).send({}).expect(202)

    expect(first.body).toHaveLength(2)
    expect(first.body.map((job: Record<string, unknown>) => job.assetId).sort()).toEqual(
      [photo.id, passportPage.id].sort()
    )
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
      assets: 2,
      stages: [
        { stage: 'preprocess', queued: 2, running: 0, completed: 0, failed: 0 },
        { stage: 'classify', queued: 0, running: 0, completed: 0, failed: 0 },
        { stage: 'extract', queued: 0, running: 0, completed: 0, failed: 0 }
      ]
    })

    await request(httpServer).get(`/api/v1/ingest/jobs/${uuidv7()}`).expect(404)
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
