import { createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import sharp from 'sharp'
import request from 'supertest'
import type { DataSourceOptions } from 'typeorm'
import { v7 as uuidv7 } from 'uuid'
import { ZipFile } from 'yazl'

import { StorageService } from '../../src/common/storage/storage.service'
import { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import { MediaModule } from '../../src/modules/media/media.module'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

const buildingId = uuidv7()

const jpeg = (r: number, g: number, b: number) =>
  sharp({ create: { width: 640, height: 480, channels: 3, background: { r, g, b } } })
    .jpeg()
    .toBuffer()

async function buildZip(zipPath: string, entries: Array<[string, Buffer]>) {
  const zipFile = new ZipFile()

  for (const [name, content] of entries) {
    zipFile.addBuffer(content, name)
  }

  await new Promise<void>((resolve, reject) => {
    zipFile.outputStream.pipe(createWriteStream(zipPath)).on('close', resolve).on('error', reject)
    zipFile.end()
  })

  return readFile(zipPath)
}

describe('Media e2e', () => {
  let workDir: string

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'media-e2e-'))
  })

  afterAll(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  test('imports a folder, deduplicates a repeated import and exposes presigned URLs', async () => {
    const putKeys: string[] = []

    const storage = {
      put: async (key: string) => {
        putKeys.push(key)
      },
      presignedGetUrl: async (key: string) => `https://minio.local/${key}?signed=1`
    }

    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: async () =>
            ({
              type: 'postgres',
              synchronize: true,
              entities: [MediaAssetEntity]
            }) as DataSourceOptions,
          dataSourceFactory: async (options?: DataSourceOptions) => {
            if (!options) {
              throw new Error('TypeORM options are required')
            }

            const created = await createPgMemTypeOrmDataSource(options)

            return created.dataSource
          }
        }),
        MediaModule
      ]
    })
      .overrideProvider(StorageService)
      .useValue(storage)
      .compile()

    const app = moduleRef.createNestApplication()

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidUnknownValues: true
      })
    )
    app.setGlobalPrefix('api/v1')
    await app.init()

    const httpServer = app.getHttpServer()

    const facade = await jpeg(10, 20, 30)
    const roof = await jpeg(200, 100, 50)
    const description = Buffer.from('Описание объекта', 'utf8')

    const archive = await buildZip(join(workDir, 'folder.zip'), [
      ['Объект 17/Паспорт/page-1.jpg', await jpeg(5, 5, 5)],
      ['Объект 17/Видео/clip.mp4', Buffer.from('not a real video', 'utf8')]
    ])

    const importAssets = async () =>
      request(httpServer)
        .post(`/api/v1/objects/${buildingId}/assets/import`)
        .field('paths', 'Объект 17/Фото/Фасад/IMG_1.jpg')
        .field('paths', 'Объект 17/Фото/Кровля/IMG_2.jpg')
        .field('paths', 'Объект 17/описание.txt')
        .attach('files', facade, { filename: 'IMG_1.jpg', contentType: 'image/jpeg' })
        .attach('files', roof, { filename: 'IMG_2.jpg', contentType: 'image/jpeg' })
        .attach('files', description, { filename: 'описание.txt', contentType: 'text/plain' })
        .attach('files', archive, { filename: 'folder.zip', contentType: 'application/zip' })
        .expect(201)

    const firstImport = await importAssets()

    expect(typeof firstImport.body.batchId).toBe('string')
    expect(firstImport.body.assets).toHaveLength(5)
    expect(firstImport.body.assets.map((asset: Record<string, unknown>) => asset.deduplicated)).toEqual([
      false,
      false,
      false,
      false,
      false
    ])

    expect(
      firstImport.body.assets.map((asset: Record<string, unknown>) => [
        asset.folderPath,
        asset.originalName,
        asset.kind
      ])
    ).toEqual([
      ['Объект 17/Фото/Фасад', 'IMG_1.jpg', 'photo'],
      ['Объект 17/Фото/Кровля', 'IMG_2.jpg', 'photo'],
      ['Объект 17', 'описание.txt', 'document'],
      ['Объект 17/Паспорт', 'page-1.jpg', 'photo'],
      ['Объект 17/Видео', 'clip.mp4', 'video']
    ])

    const secondImport = await importAssets()

    expect(secondImport.body.assets.map((asset: Record<string, unknown>) => asset.deduplicated)).toEqual([
      true,
      true,
      true,
      true,
      true
    ])
    expect(secondImport.body.assets.map((asset: Record<string, unknown>) => asset.id)).toEqual(
      firstImport.body.assets.map((asset: Record<string, unknown>) => asset.id)
    )

    const listRes = await request(httpServer).get(`/api/v1/objects/${buildingId}/assets`).expect(200)

    expect(listRes.body).toHaveLength(5)

    const photosRes = await request(httpServer)
      .get(`/api/v1/objects/${buildingId}/assets?kind=photo&status=processed`)
      .expect(200)

    expect(photosRes.body).toHaveLength(3)

    const uploadRes = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/assets`)
      .field('kind', 'passport_page')
      .field('folderPath', 'Ручная загрузка')
      .attach('file', await jpeg(1, 2, 3), { filename: 'single.jpg', contentType: 'image/jpeg' })
      .expect(201)

    expect(uploadRes.body.deduplicated).toBe(false)
    expect(uploadRes.body.asset.kind).toBe('passport_page')
    expect(uploadRes.body.asset.folderPath).toBe('Ручная загрузка')

    const detailRes = await request(httpServer).get(`/api/v1/assets/${uploadRes.body.asset.id}`).expect(200)

    expect(detailRes.body.rawUrl).toBe(`https://minio.local/${uploadRes.body.asset.s3KeyRaw}?signed=1`)
    expect(detailRes.body.previewUrl).toBe(`https://minio.local/${uploadRes.body.asset.s3KeyPreview}?signed=1`)

    // Имя файла приезжает из заголовка (latin1), folderPath — из поля формы (уже UTF-8):
    // склеивать их можно только после разбора имени.
    const cyrillicUploadRes = await request(httpServer)
      .post(`/api/v1/objects/${buildingId}/assets`)
      .field('folderPath', 'Объект/Документы')
      .attach('file', await jpeg(4, 5, 6), { filename: 'Менделеева 61.jpg', contentType: 'image/jpeg' })
      .expect(201)

    expect(cyrillicUploadRes.body.asset.folderPath).toBe('Объект/Документы')
    expect(cyrillicUploadRes.body.asset.originalName).toBe('Менделеева 61.jpg')

    // 5 картинок × (raw + preview + work) + txt + mp4
    expect(putKeys).toHaveLength(17)

    await app.close()
  })
})
