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
import { DatasetModule } from '../../src/modules/dataset/dataset.module'
import { DocRenderClient } from '../../src/modules/dataset/doc-render.client'
import { ObjectDatasetEntity } from '../../src/modules/dataset/entities/object-dataset.entity'
import { DraftingModule } from '../../src/modules/drafting/drafting.module'
import { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestModule } from '../../src/modules/ingest/ingest.module'
import { INGEST_STAGES, QUEUE_BY_STAGE } from '../../src/modules/ingest/ingest.constants'
import { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

const engineerId = uuidv7()

const norms = [
  { key: 'gost_31937', designation: 'ГОСТ 31937-2024', title: 'Здания и сооружения' },
  { key: 'sp_13_102', designation: 'СП 13-102-2003', title: 'Правила обследования' }
]

const docRender = { validate: jest.fn(), norms: jest.fn(async () => norms) }
const llm = { chat: jest.fn() }

/** Ответ живой модели: JSON в content, как его отдаёт OpenAI-совместимый сервер. */
function answer(payload: Record<string, unknown>): void {
  llm.chat.mockResolvedValueOnce({ content: JSON.stringify(payload), logS3Key: null })
}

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

describe('Section drafts e2e', () => {
  let app: INestApplication
  let assets: Repository<MediaAssetEntity>
  let extractions: Repository<ExtractionResultEntity>

  beforeAll(async () => {
    const builder = Test.createTestingModule({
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
        DatasetModule,
        DraftingModule
      ]
    })

    for (const stage of INGEST_STAGES) {
      builder
        .overrideProvider(getQueueToken(QUEUE_BY_STAGE[stage]))
        .useValue({ add: jest.fn(async () => undefined), close: jest.fn(async () => undefined) })
    }

    const moduleRef = await builder
      .overrideProvider(StorageService)
      .useValue({ getBuffer: jest.fn() })
      .overrideProvider(LlmClient)
      .useValue(llm)
      .overrideProvider(DocRenderClient)
      .useValue(docRender)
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

  beforeEach(() => {
    llm.chat.mockReset()
  })

  /** Датасет с конструкцией «Фундаменты»: дефекты с фото и строка паспорта о материале. */
  async function seed(buildingId: string, defects: Array<{ text: string }>): Promise<string> {
    const photo = await assets.save(assets.create(assetRow(buildingId)))
    const page = await assets.save(assets.create(assetRow(buildingId)))

    await extractions.save(
      extractions.create({
        assetId: page.id,
        buildingId,
        type: 'passport_extraction',
        payload: {
          'materials.foundations': {
            value: 'Ленточные бутобетонные, глубина заложения 1,8 м',
            confidence: 0.9,
            quote: 'Фундаменты ленточные бутобетонные'
          }
        },
        confidence: 0.9,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted'
      })
    )

    const extraction = await extractions.save(
      extractions.create({
        assetId: photo.id,
        buildingId,
        type: 'defect_extraction',
        payload: { element_key: 'foundations', caption: 'Фундаменты', not_visible: false, defects },
        confidence: 0.7,
        schemaVersion: '1.0.0',
        promptVersion: '1.0.0',
        reviewStatus: 'accepted'
      })
    )

    await request(app.getHttpServer()).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    return extraction.id
  }

  test('черновик доезжает до датасета только через ревью', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()
    const text =
      'В результате визуального обследования установлено, что фундаменты здания ленточные бутобетонные, ' +
      'глубина заложения 1,8 м от уровня планировочной отметки земли.'

    await seed(buildingId, [{ text: 'Выветривание раствора бутовой кладки на глубину до 15 мм' }])
    answer({ text, refusal: null })

    const drafted = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['description'] })
      .expect(200)

    expect(drafted.body).toMatchObject({ version: 1, promptVersion: '1.0.0' })
    expect(drafted.body.items).toEqual([
      { key: 'foundations', field: 'description', status: 'drafted', extractionId: expect.any(String) }
    ])

    const stored = await extractions.findOneOrFail({ where: { id: drafted.body.items[0].extractionId } })

    expect(stored).toMatchObject({
      type: 'section_draft',
      assetId: null,
      subjectKey: 'constructions.foundations.description',
      reviewStatus: 'pending_review',
      payload: { key: 'foundations', field: 'description', text }
    })

    // Пересборка до ревью: текста в датасете нет.
    const pending = await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    expect(pending.body.data.constructions[0].description).toBeUndefined()

    await request(httpServer)
      .post(`/api/v1/extractions/${stored.id}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'accept' })
      .expect(200)

    const accepted = await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    expect(accepted.body.data.constructions[0].description).toBe(text)
    expect(accepted.body.provenance['constructions[0].description']).toMatchObject({
      method: 'llm',
      extractionId: stored.id,
      reviewedBy: engineerId
    })

    // Правка инженера важнее ответа модели и переживает повторную генерацию черновика.
    await request(httpServer)
      .post(`/api/v1/extractions/${stored.id}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'edit', patch: { text: 'Фундаменты ленточные бутобетонные.' } })
      .expect(200)

    const again = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['description'] })
      .expect(200)

    expect(again.body.items).toEqual([{ key: 'foundations', field: 'description', status: 'reviewed' }])
    expect(llm.chat).toHaveBeenCalledTimes(1)

    const edited = await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    expect(edited.body.data.constructions[0].description).toBe('Фундаменты ленточные бутобетонные.')
  })

  test('нет дефектов — рекомендации нет; отказ модели черновика не создаёт', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()

    await seed(buildingId, [])

    const refused = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['recommendation'] })
      .expect(200)

    expect(refused.body.items).toEqual([
      { key: 'foundations', field: 'recommendation', status: 'refused', reason: 'дефекты не выявлены: устранять нечего' }
    ])
    // Рекомендация без дефектов не стоит даже вызова модели.
    expect(llm.chat).not.toHaveBeenCalled()

    answer({ text: null, refusal: 'Данных о конструкции недостаточно.' })

    const modelRefusal = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['description'] })
      .expect(200)

    expect(modelRefusal.body.items).toEqual([
      { key: 'foundations', field: 'description', status: 'refused', reason: 'Данных о конструкции недостаточно.' }
    ])
    expect(await extractions.count({ where: { buildingId, type: 'section_draft' } })).toBe(0)
  })

  test('ссылка на норматив вне справочника закрывает приём «в один клик»', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()

    await seed(buildingId, [{ text: 'Выветривание раствора бутовой кладки' }])
    answer({
      text:
        'Необходимо выполнить восстановление кладки фундаментов в соответствии с требованиями ' +
        'СНиП 2.02.01-83 и ГОСТ 31937-2024.',
      refusal: null
    })

    const drafted = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['recommendation'] })
      .expect(200)

    // Обозначение из справочника нареканий не вызывает, постороннее — вызывает.
    expect(drafted.body.items[0]).toMatchObject({ status: 'drafted', issues: ['СНиП 2.02.01-83'] })

    const stored = await extractions.findOneOrFail({ where: { id: drafted.body.items[0].extractionId } })

    expect(stored.findings).toEqual([
      {
        path: 'constructions.foundations.recommendation',
        issue: 'ссылка на нормативный документ вне справочника: СНиП 2.02.01-83',
        severity: 'error'
      }
    ])

    await request(httpServer).post(`/api/v1/extractions/${stored.id}/review`).send({ action: 'accept' }).expect(422)
  })

  test('дефект, работы по которому не названы, виден инженеру и приём не закрывает', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()

    await seed(buildingId, [
      { text: 'Выветривание раствора швов на глубину до 20 мм' },
      { text: 'Многочисленные протечки в подвальное помещение' }
    ])
    answer({ text: 'Необходимо выполнить восстановление расшивки швов кладки.', refusal: null })

    const drafted = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['recommendation'] })
      .expect(200)

    expect(drafted.body.items[0]).toMatchObject({
      status: 'drafted',
      uncovered: ['Многочисленные протечки в подвальное помещение']
    })

    const stored = await extractions.findOneOrFail({ where: { id: drafted.body.items[0].extractionId } })

    expect(stored.findings).toEqual([
      {
        path: 'constructions.foundations.recommendation',
        issue: 'в рекомендации не названы работы по дефекту: «Многочисленные протечки в подвальное помещение»',
        severity: 'warn',
        suggestion: expect.any(String)
      }
    ])

    // Проверка сравнивает слова, а не смысл: подозрение показывается, но приём не блокирует.
    await request(httpServer).post(`/api/v1/extractions/${stored.id}/review`).send({ action: 'accept' }).expect(200)
  })

  test('принятый черновик по изменившимся дефектам возвращается на пересмотр', async () => {
    const buildingId = uuidv7()
    const httpServer = app.getHttpServer()
    const defect = await seed(buildingId, [{ text: 'Выветривание раствора бутовой кладки на глубину до 15 мм' }])

    answer({ text: 'Необходимо выполнить восстановление выветренных участков бутовой кладки.', refusal: null })

    const first = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['recommendation'] })
      .expect(200)

    const draftId = first.body.items[0].extractionId

    await request(httpServer)
      .post(`/api/v1/extractions/${draftId}/review`)
      .set('x-user-id', engineerId)
      .send({ action: 'accept' })
      .expect(200)

    const accepted = await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    expect(accepted.body.data.constructions[0].recommendation).toBe(
      'Необходимо выполнить восстановление выветренных участков бутовой кладки.'
    )

    // Инженер дописал дефект: принятая рекомендация про него ничего не знает.
    await request(httpServer)
      .post(`/api/v1/extractions/${defect}/review`)
      .set('x-user-id', engineerId)
      .send({
        action: 'edit',
        patch: {
          defects: [
            { text: 'Выветривание раствора бутовой кладки на глубину до 15 мм' },
            { text: 'Замачивание кладки цоколя на участках примыкания разрушенной отмостки' }
          ]
        }
      })
      .expect(200)

    await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    const stale = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['recommendation'] })
      .expect(200)

    expect(stale.body.items).toEqual([
      {
        key: 'foundations',
        field: 'recommendation',
        status: 'stale',
        extractionId: draftId,
        reason: 'добавлено «Замачивание кладки цоколя на участках примыкания разрушенной отмостки»'
      }
    ])
    // Устаревший текст не переписывается тем же вызовом, который сообщил о его устаревании.
    expect(llm.chat).toHaveBeenCalledTimes(1)

    const returned = await extractions.findOneOrFail({ where: { id: draftId } })

    expect(returned.reviewStatus).toBe('pending_review')
    expect(returned.findings).toEqual([
      {
        path: 'constructions.foundations.recommendation',
        issue: expect.stringContaining('Черновик написан по другим данным'),
        severity: 'error',
        suggestion: expect.any(String)
      }
    ])

    // Устаревший текст уходит из датасета сам: сборка берёт только проверенные записи.
    const without = await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    expect(without.body.data.constructions[0].recommendation).toBeUndefined()
    await request(httpServer).post(`/api/v1/extractions/${draftId}/review`).send({ action: 'accept' }).expect(422)

    // Повторный вызов пишет черновик по новым дефектам — и замечание об устаревании снимается.
    answer({
      text: 'Необходимо выполнить восстановление выветренных участков бутовой кладки и гидроизоляции цоколя.',
      refusal: null
    })

    const again = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/drafts`)
      .send({ fields: ['recommendation'] })
      .expect(200)

    expect(again.body.items).toEqual([
      { key: 'foundations', field: 'recommendation', status: 'drafted', extractionId: draftId }
    ])

    const rewritten = await extractions.findOneOrFail({ where: { id: draftId } })

    expect(rewritten.findings).toBeNull()
    await request(httpServer).post(`/api/v1/extractions/${draftId}/review`).send({ action: 'accept' }).expect(200)

    const fresh = await request(httpServer).post(`/api/v1/objects/${buildingId}/dataset/rebuild`).expect(201)

    expect(fresh.body.data.constructions[0].recommendation).toBe(
      'Необходимо выполнить восстановление выветренных участков бутовой кладки и гидроизоляции цоколя.'
    )
  })
})
