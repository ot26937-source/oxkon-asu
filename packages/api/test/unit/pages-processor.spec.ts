import { createWriteStream } from 'node:fs'

import { UnrecoverableError } from 'bullmq'
import type { Job } from 'bullmq'
import { ZipFile } from 'yazl'

import type { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { IngestJobRunner } from '../../src/modules/ingest/ingest-job.runner'
import { buildJobId, promptVersionForStage } from '../../src/modules/ingest/ingest.constants'
import { PagesProcessor } from '../../src/modules/ingest/processors/pages.processor'
import type { StageJobData } from '../../src/modules/ingest/queue.options'
import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af301'
const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af302'

/** Архив страниц, как его отдаёт doc-render: page-0001.jpg, page-0002.jpg, … */
async function writePagesZip(zipPath: string, pages: number): Promise<void> {
  const zipFile = new ZipFile()

  for (let page = 1; page <= pages; page += 1) {
    zipFile.addBuffer(Buffer.from(`page ${page} bytes`, 'utf8'), `page-${String(page).padStart(4, '0')}.jpg`)
  }

  await new Promise<void>((resolve, reject) => {
    zipFile.outputStream.pipe(createWriteStream(zipPath)).on('close', resolve).on('error', reject)
    zipFile.end()
  })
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

function scan(overrides: Partial<MediaAssetEntity> = {}): MediaAssetEntity {
  return {
    id: assetId,
    buildingId,
    kind: 'document',
    originalName: 'Менделеева 61.pdf',
    folderPath: 'Объект/Документы',
    s3KeyRaw: `raw/${buildingId}/scan.pdf`,
    s3KeyWork: null,
    ...overrides
  } as MediaAssetEntity
}

function harness(pages = 3) {
  const jobs = repositoryStub<IngestJobEntity>()
  const registered: Array<Record<string, unknown>> = []

  return {
    jobs,
    registered,
    assets: repositoryStub<MediaAssetEntity>([scan()]),
    runner: new IngestJobRunner(jobs as never),
    pages: {
      // doc-render кладёт архив на диск процессора: тот же путь, что и в бою.
      download: jest.fn(async (_s3Key: string, _fileName: string, destPath: string) => {
        await writePagesZip(destPath, pages)
      })
    },
    media: {
      register: jest.fn(async (building: string, input: Record<string, unknown>) => {
        registered.push({ building, ...input })

        // Тот же файл второй раз — дедупликация media-слоя по sha256.
        const seen = registered.filter(item => item.relativePath === input.relativePath).length > 1

        return { asset: { id: `page-${registered.length}`, buildingId: building }, deduplicated: seen }
      })
    },
    preprocessQueue: { add: jest.fn(async () => undefined) }
  }
}

function bullJob(): Job<StageJobData> {
  return { data: { assetId }, attemptsMade: 0, opts: { attempts: 3 } } as Job<StageJobData>
}

describe('Scanned pdf pages processor', () => {
  test('registers every page with its parent and page number, and starts the photo pipeline', async () => {
    const h = harness(3)
    const processor = new PagesProcessor(
      h.runner,
      h.assets as never,
      h.pages as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await processor.process(bullJob())

    expect(h.pages.download).toHaveBeenCalledWith(
      `raw/${buildingId}/scan.pdf`,
      'Менделеева 61.pdf',
      expect.stringContaining('pages.zip')
    )

    // У каждой страницы есть источник: родительский документ и её номер.
    expect(h.registered).toEqual([
      expect.objectContaining({
        building: buildingId,
        relativePath: 'Объект/Документы/Менделеева 61-p1.jpg',
        mime: 'image/jpeg',
        kind: 'pdf_page',
        parentAssetId: assetId,
        pageNumber: 1
      }),
      expect.objectContaining({ relativePath: 'Объект/Документы/Менделеева 61-p2.jpg', pageNumber: 2 }),
      expect.objectContaining({ relativePath: 'Объект/Документы/Менделеева 61-p3.jpg', pageNumber: 3 })
    ])

    // Страницы идут обычным фото-конвейером с самого начала: classify решит, что это.
    expect(h.preprocessQueue.add).toHaveBeenCalledTimes(3)
    expect((h.preprocessQueue.add as jest.Mock).mock.calls[0][2].jobId).toBe(
      buildJobId('page-1', 'preprocess', promptVersionForStage('preprocess'))
    )

    expect(h.jobs.rows[0]).toMatchObject({ assetId, stage: 'pages', status: 'completed', attempts: 1 })
  })

  test('a page already known to the media layer does not re-enter the pipeline', async () => {
    const h = harness(2)
    const processor = new PagesProcessor(
      h.runner,
      h.assets as never,
      h.pages as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await processor.process(bullJob())
    await processor.process(bullJob())

    expect(h.media.register).toHaveBeenCalledTimes(4)
    // Повтор стадии не оплачивает LLM второй раз за те же страницы.
    expect(h.preprocessQueue.add).toHaveBeenCalledTimes(2)
  })

  test('a document doc-render refuses to rasterize fails the job for good', async () => {
    const h = harness()

    h.pages.download.mockRejectedValueOnce(new UnrecoverableError('PDF rasterization rejected the document'))

    const processor = new PagesProcessor(
      h.runner,
      h.assets as never,
      h.pages as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)

    expect(h.media.register).not.toHaveBeenCalled()
    expect(h.jobs.rows[0].status).toBe('failed')
  })
})
