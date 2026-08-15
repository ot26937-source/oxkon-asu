import { join } from 'node:path'

import { getQueueToken } from '@nestjs/bullmq'
import { ValidationPipe } from '@nestjs/common'
import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm'
import { DataType } from 'pg-mem'
import request from 'supertest'
import type { DataSourceOptions, Repository } from 'typeorm'
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid'

import { StorageService } from '../../src/common/storage/storage.service'
import { DocRenderClient } from '../../src/modules/dataset/doc-render.client'
import { ObjectDatasetEntity } from '../../src/modules/dataset/entities/object-dataset.entity'
import { DocumentRenderClient, RenderRejectedError } from '../../src/modules/documents/doc-render.client'
import { DocumentRenderService } from '../../src/modules/documents/document-render.service'
import { DOCUMENT_RENDER_QUEUE } from '../../src/modules/documents/documents.constants'
import { DocumentsModule } from '../../src/modules/documents/documents.module'
import { DocumentArtifactEntity } from '../../src/modules/documents/entities/document-artifact.entity'
import { DocumentJobEntity } from '../../src/modules/documents/entities/document-job.entity'
import { DocumentTemplateEntity } from '../../src/modules/documents/entities/document-template.entity'
import { TemplateVersionEntity } from '../../src/modules/documents/entities/template-version.entity'
import { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

const queue = { add: jest.fn(async () => undefined), close: jest.fn(async () => undefined) }

const docRender = { render: jest.fn() }

const datasetDocRender = { validate: jest.fn() }

const storage = {
  put: jest.fn(async () => undefined),
  presignedGetUrl: jest.fn(async (key: string) => `https://minio.local/${key}?signed`)
}

let templateSeq = 0

const nextTemplateKey = () => `tzk-${++templateSeq}`

function assetRow(buildingId: string): Partial<MediaAssetEntity> {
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
    status: 'processed'
  }
}

/** Минимальный датасет: рендер проверяется на моке, полнота — забота doc-render. */
function datasetPatch(assetId: string) {
  return {
    object: { address: 'ул. Маресьева, д. 1' },
    photos: [
      { id: 1, asset_id: assetId, caption: 'Разрушение отмостки' },
      { id: 2, asset_id: 'golden/photo-02.jpg', caption: 'Общий вид' }
    ]
  }
}

describe('Documents e2e', () => {
  let app: INestApplication
  let assets: Repository<MediaAssetEntity>
  let templates: Repository<DocumentTemplateEntity>
  let jobs: Repository<DocumentJobEntity>
  let renderService: DocumentRenderService

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: async () =>
            ({
              type: 'postgres',
              // Схему создают миграции, а не synchronize: сид шаблона ТЗК — часть чистой установки.
              synchronize: false,
              migrations: [join(__dirname, '../../src/migrations/*.ts')],
              entities: [
                MediaAssetEntity,
                ExtractionResultEntity,
                ObjectDatasetEntity,
                DocumentTemplateEntity,
                TemplateVersionEntity,
                DocumentJobEntity,
                DocumentArtifactEntity
              ]
            }) as DataSourceOptions,
          dataSourceFactory: async (options?: DataSourceOptions) => {
            if (!options) {
              throw new Error('TypeORM options are required')
            }

            const { db, dataSource } = await createPgMemTypeOrmDataSource(options)

            // uuid_generate_v4 — default первичных ключей в самой первой миграции.
            db.public.registerFunction({
              name: 'uuid_generate_v4',
              returns: DataType.uuid,
              impure: true,
              implementation: () => uuidv4()
            })
            await dataSource.runMigrations()

            return dataSource
          }
        }),
        DocumentsModule
      ]
    })
      .overrideProvider(getQueueToken(DOCUMENT_RENDER_QUEUE))
      .useValue(queue)
      .overrideProvider(StorageService)
      .useValue(storage)
      .overrideProvider(DocumentRenderClient)
      .useValue(docRender)
      .overrideProvider(DocRenderClient)
      .useValue(datasetDocRender)
      .compile()

    app = moduleRef.createNestApplication()

    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }))
    app.setGlobalPrefix('api/v1')
    await app.init()

    assets = moduleRef.get(getRepositoryToken(MediaAssetEntity))
    templates = moduleRef.get(getRepositoryToken(DocumentTemplateEntity))
    jobs = moduleRef.get(getRepositoryToken(DocumentJobEntity))
    renderService = moduleRef.get(DocumentRenderService)
  })

  afterAll(async () => {
    await app.close()
  })

  /** Здание с датасетом версии 1 (draft), одним ассетом-фотографией и своим шаблоном. */
  async function prepare() {
    const buildingId = uuidv7()
    const asset = await assets.save(assets.create(assetRow(buildingId)))
    const template = await templates.save(templates.create({ key: nextTemplateKey(), name: 'ТЗК' }))

    await request(app.getHttpServer())
      .patch(`/api/v1/objects/${buildingId}/dataset`)
      .send(datasetPatch(asset.id))
      .expect(200)

    return { buildingId, assetId: asset.id, templateKey: template.key }
  }

  test('a clean install already has the "tzk" template: its render is queued instead of 404', async () => {
    const { buildingId } = await prepare()

    // Строку шаблона никто не заводил руками — она приехала миграцией.
    expect(await templates.count({ where: { key: 'tzk' } })).toBe(1)

    const created = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey: 'tzk', mode: 'draft' })
      .expect(202)

    expect(created.body).toMatchObject({ status: 'queued' })
  })

  test('the sha256 of the template doc-render actually used reaches the document', async () => {
    const { buildingId } = await prepare()
    const templateSha256 = 'b'.repeat(64)

    const created = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey: 'tzk', mode: 'draft' })
      .expect(202)

    docRender.render.mockResolvedValueOnce({
      artifacts: [{ type: 'docx', s3Key: 'artifacts/doc.2/tzk.docx', sha256: 'a'.repeat(64), bytes: 4096 }],
      template: { sha256: templateSha256, path: '/app/templates/tzk.docx' },
      warnings: [],
      cached: false
    })

    await renderService.run(created.body.documentJobId, true)

    const document = await request(app.getHttpServer())
      .get(`/api/v1/documents/${created.body.documentJobId}`)
      .expect(200)

    // Версии в реестре нет (шаблон из образа doc-render), поэтому чем собран документ — говорит только хэш.
    expect(document.body).toMatchObject({ status: 'completed', templateVersion: null, templateSha256 })
  })

  test('mode=final is refused while the dataset version is not approved', async () => {
    const { buildingId, templateKey } = await prepare()

    const refused = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey, mode: 'final' })
      .expect(409)

    expect(refused.body.message).toContain('version 1')
    expect(refused.body.message).toContain('draft')
    expect(await jobs.count({ where: { buildingId } })).toBe(0)
    expect(queue.add).not.toHaveBeenCalled()

    // Черновик рендерится по любой версии.
    const draft = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey, mode: 'draft' })
      .expect(202)

    expect(draft.body).toMatchObject({ status: 'queued' })
    expect(queue.add).toHaveBeenCalledTimes(1)

    // После утверждения версии тот же запрос принимается.
    datasetDocRender.validate.mockResolvedValueOnce({ ok: true, missing: [], errors: [] })
    await request(app.getHttpServer())
      .post(`/api/v1/objects/${buildingId}/dataset/approve`)
      .send({ version: 1 })
      .expect(200)

    const final = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey, mode: 'final' })
      .expect(202)

    expect(final.body.documentJobId).not.toBe(draft.body.documentJobId)
  })

  test('the same input returns the same document instead of a second render', async () => {
    const { buildingId, templateKey } = await prepare()
    const body = { buildingId, templateKey, mode: 'draft', options: { pdf: false, watermark: 'ЧЕРНОВИК' } }

    const first = await request(app.getHttpServer()).post('/api/v1/documents').send(body).expect(202)

    // Порядок ключей options на ключ генерации не влияет.
    const repeated = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ ...body, options: { watermark: 'ЧЕРНОВИК', pdf: false } })
      .expect(202)

    expect(repeated.body.documentJobId).toBe(first.body.documentJobId)
    expect(await jobs.count({ where: { buildingId } })).toBe(1)
    expect(queue.add).toHaveBeenCalledTimes(1)

    // Другие опции — другой документ.
    const other = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ ...body, options: { pdf: false } })
      .expect(202)

    expect(other.body.documentJobId).not.toBe(first.body.documentJobId)
    expect(await jobs.count({ where: { buildingId } })).toBe(2)
  })

  test('the worker renders the pinned dataset version and publishes its artifacts', async () => {
    const { buildingId, assetId, templateKey } = await prepare()
    const asset = await assets.findOneOrFail({ where: { id: assetId } })

    const created = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey, mode: 'draft' })
      .expect(202)

    docRender.render.mockResolvedValueOnce({
      artifacts: [{ type: 'docx', s3Key: 'artifacts/doc.1/tzk.docx', sha256: 'a'.repeat(64), bytes: 1579766 }],
      warnings: ['фото 4: изображение не найдено'],
      cached: false
    })

    await renderService.run(created.body.documentJobId, true)

    const [renderRequest] = docRender.render.mock.calls.at(-1) as [Record<string, unknown>]

    expect(renderRequest).toMatchObject({
      dataset: { s3Key: `datasets/${buildingId}/v1.json` },
      options: { mode: 'draft' },
      // asset_id, не разрешимый в ассет (golden-ключ), остаётся на откуп doc-render.
      photos: [{ id: 1, s3Key: asset.s3KeyWork }]
    })
    // Реестр шаблонов пуст → шаблон из образа doc-render.
    expect(renderRequest.template).toBeUndefined()
    expect(storage.put).toHaveBeenCalledWith(
      `datasets/${buildingId}/v1.json`,
      expect.any(Buffer),
      'application/json',
      expect.any(Number)
    )

    const document = await request(app.getHttpServer())
      .get(`/api/v1/documents/${created.body.documentJobId}`)
      .expect(200)

    expect(document.body).toMatchObject({
      status: 'completed',
      mode: 'draft',
      templateVersion: null,
      datasetVersion: 1,
      warnings: ['фото 4: изображение не найдено'],
      error: null,
      artifacts: [
        {
          type: 'docx',
          presignedUrl: 'https://minio.local/artifacts/doc.1/tzk.docx?signed',
          sha256: 'a'.repeat(64),
          bytes: 1579766
        }
      ]
    })

    const history = await request(app.getHttpServer()).get(`/api/v1/documents?buildingId=${buildingId}`).expect(200)

    expect(history.body).toHaveLength(1)
    expect(history.body[0].id).toBe(created.body.documentJobId)
  })

  test('a doc-render rejection fails the document with its reason and stops the retries', async () => {
    const { buildingId, templateKey } = await prepare()

    const created = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .send({ buildingId, templateKey, mode: 'draft' })
      .expect(202)

    const reason = 'doc-render rejected the render 422: {"code":"dataset_invalid","errors":["overall: нет поля category"]}'

    docRender.render.mockRejectedValueOnce(new RenderRejectedError(reason))

    // Ошибка помечена неретраибельной: очередь не повторяет заведомо детерминированный отказ.
    await expect(renderService.run(created.body.documentJobId, false)).rejects.toThrow('dataset_invalid')

    const failed = await request(app.getHttpServer())
      .get(`/api/v1/documents/${created.body.documentJobId}`)
      .expect(200)

    expect(failed.body).toMatchObject({ status: 'failed', error: reason, artifacts: [] })

    // Сетевой сбой оставляет задание в очереди, пока попытки не исчерпаны.
    docRender.render.mockRejectedValueOnce(new Error('doc-render is unreachable'))
    await expect(renderService.run(created.body.documentJobId, false)).rejects.toThrow('unreachable')
    expect((await jobs.findOneOrFail({ where: { id: created.body.documentJobId } })).status).toBe('queued')
  })

  test('the template registry serves templates and their versions', async () => {
    const httpServer = app.getHttpServer()
    const key = nextTemplateKey()

    const created = await request(httpServer).post('/api/v1/templates').send({ key, name: 'ТЗК' }).expect(201)

    expect(created.body).toMatchObject({ key, name: 'ТЗК', engine: 'docxtpl' })
    expect(await request(httpServer).get(`/api/v1/templates/${key}/versions`).expect(200)).toHaveProperty('body', [])
    await request(httpServer).get(`/api/v1/templates/${key}-missing/versions`).expect(404)

    const templateVersion = await request(httpServer).get('/api/v1/templates').expect(200)

    expect(templateVersion.body.some((item: DocumentTemplateEntity) => item.key === key)).toBe(true)

    // Несуществующий шаблон — отказ до постановки джобы.
    await request(httpServer)
      .post('/api/v1/documents')
      .send({ buildingId: uuidv7(), templateKey: 'no-such-template', mode: 'draft' })
      .expect(404)
  })
})
