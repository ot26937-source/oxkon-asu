import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import sharp from 'sharp'

import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import { MediaService } from '../../src/modules/media/media.service'

const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af001'

function createRepositoryStub() {
  const rows: MediaAssetEntity[] = []

  return {
    rows,
    findOne: jest.fn(async ({ where }: { where: Partial<MediaAssetEntity> }) => {
      return (
        rows.find(row =>
          Object.entries(where).every(([key, value]) => row[key as keyof MediaAssetEntity] === value)
        ) ?? null
      )
    }),
    create: jest.fn((data: Partial<MediaAssetEntity>) => ({ ...data }) as MediaAssetEntity),
    save: jest.fn(async (entity: MediaAssetEntity) => {
      entity.id = `asset-${rows.length + 1}`
      rows.push(entity)

      return entity
    })
  }
}

describe('MediaService', () => {
  let workDir: string

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'media-service-test-'))
  })

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true })
  })

  async function writeImage(name: string, background: { r: number; g: number; b: number }) {
    const filePath = join(workDir, name)

    await writeFile(
      filePath,
      await sharp({ create: { width: 900, height: 600, channels: 3, background } })
        .jpeg()
        .toBuffer()
    )

    return filePath
  }

  test('stores raw, preview and work copies of an image under the expected keys', async () => {
    const repository = createRepositoryStub()
    const storage = { put: jest.fn(async (_key: string) => undefined) }
    const service = new MediaService(repository as never, storage as never)

    const { asset, deduplicated } = await service.register(buildingId, {
      filePath: await writeImage('IMG_1.JPG', { r: 10, g: 20, b: 30 }),
      relativePath: 'Объект/Фото/IMG_1.JPG',
      mime: 'image/jpeg'
    })

    expect(deduplicated).toBe(false)
    expect(asset.folderPath).toBe('Объект/Фото')
    expect(asset.originalName).toBe('IMG_1.JPG')
    expect(asset.kind).toBe('photo')
    expect(asset.status).toBe('processed')
    expect(asset.width).toBe(900)
    expect(asset.height).toBe(600)

    expect(asset.s3KeyRaw).toBe(`raw/${buildingId}/${asset.sha256}.jpg`)
    expect(asset.s3KeyPreview).toBe(`preview/${buildingId}/${asset.sha256}.webp`)
    expect(asset.s3KeyWork).toBe(`work/${buildingId}/${asset.sha256}.jpg`)

    expect(storage.put.mock.calls.map(call => call[0])).toEqual([
      asset.s3KeyRaw,
      asset.s3KeyPreview,
      asset.s3KeyWork
    ])
  })

  test('deduplicates the same content uploaded twice into the same building', async () => {
    const repository = createRepositoryStub()
    const storage = { put: jest.fn(async (_key: string) => undefined) }
    const service = new MediaService(repository as never, storage as never)

    const first = await service.register(buildingId, {
      filePath: await writeImage('IMG_1.JPG', { r: 10, g: 20, b: 30 }),
      relativePath: 'Фото/IMG_1.JPG',
      mime: 'image/jpeg'
    })

    const second = await service.register(buildingId, {
      filePath: await writeImage('COPY.JPG', { r: 10, g: 20, b: 30 }),
      relativePath: 'Другая папка/COPY.JPG',
      mime: 'image/jpeg'
    })

    expect(second.deduplicated).toBe(true)
    expect(second.asset.id).toBe(first.asset.id)
    expect(second.asset.folderPath).toBe('Фото')
    expect(repository.rows).toHaveLength(1)
    expect(repository.save).toHaveBeenCalledTimes(1)
    expect(storage.put).toHaveBeenCalledTimes(3)
  })

  test('resolves a concurrent duplicate insert instead of failing', async () => {
    const repository = createRepositoryStub()
    const storage = { put: jest.fn(async (_key: string) => undefined) }
    const service = new MediaService(repository as never, storage as never)

    // Дубль появляется между findOne и save — так выглядит гонка двух запросов.
    repository.save.mockImplementationOnce(async (entity: MediaAssetEntity) => {
      repository.rows.push(Object.assign(entity, { id: 'asset-winner' }))

      throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' })
    })

    const { asset, deduplicated } = await service.register(buildingId, {
      filePath: await writeImage('IMG_1.JPG', { r: 10, g: 20, b: 30 }),
      relativePath: 'Фото/IMG_1.JPG',
      mime: 'image/jpeg'
    })

    expect(deduplicated).toBe(true)
    expect(asset.id).toBe('asset-winner')
    expect(repository.rows).toHaveLength(1)
  })

  test('registers a non-image without derivatives', async () => {
    const repository = createRepositoryStub()
    const storage = { put: jest.fn(async (_key: string) => undefined) }
    const service = new MediaService(repository as never, storage as never)

    const filePath = join(workDir, 'описание.txt')

    await writeFile(filePath, 'Описание объекта')

    const { asset } = await service.register(buildingId, {
      filePath,
      relativePath: 'Объект/описание.txt',
      mime: 'text/plain'
    })

    expect(asset.kind).toBe('document')
    expect(asset.status).toBe('registered')
    expect(asset.s3KeyPreview).toBeUndefined()
    expect(storage.put).toHaveBeenCalledTimes(1)
  })
})
