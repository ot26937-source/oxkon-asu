import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

import { UnrecoverableError } from 'bullmq'
import type { Job } from 'bullmq'
import sharp from 'sharp'

import { IngestJobRunner } from '../../src/modules/ingest/ingest-job.runner'
import { buildJobId, promptVersionForStage } from '../../src/modules/ingest/ingest.constants'
import type { IngestJobEntity } from '../../src/modules/ingest/entities/ingest-job.entity'
import { FramesProcessor } from '../../src/modules/ingest/processors/frames.processor'
import type { StageJobData } from '../../src/modules/ingest/queue.options'
import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'
import * as videoFrames from '../../src/modules/ingest/video-frames'

const assetId = '0195f995-1e26-7ab8-b4d5-7f50df4af101'
const buildingId = '0195f995-1e26-7ab8-b4d5-7f50df4af102'

/** Реальный ffmpeg в юнит-тесте не нужен: подменяется только нарезка, дедуп остаётся настоящим. */
jest.spyOn(videoFrames, 'extractFrames')

const extractFrames = videoFrames.extractFrames as jest.MockedFunction<typeof videoFrames.extractFrames>

let workdir: string

async function writeFrame(name: string, shift: number): Promise<string> {
  const width = 160
  const height = 120
  const pixels = Buffer.alloc(width * height * 3)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = Math.min(255, Math.max(0, 128 + 90 * Math.sin((2 * Math.PI * (x + shift)) / 80)))
      const offset = (y * width + x) * 3

      pixels[offset] = value
      pixels[offset + 1] = value
      pixels[offset + 2] = value
    }
  }

  const path = join(workdir, name)

  await writeFile(path, await sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg().toBuffer())

  return path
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

function video(overrides: Partial<MediaAssetEntity> = {}): MediaAssetEntity {
  return {
    id: assetId,
    buildingId,
    kind: 'video',
    originalName: 'VID_0007.MP4',
    folderPath: 'Объект/Видео',
    s3KeyRaw: `raw/${buildingId}/video.mp4`,
    s3KeyWork: null,
    ...overrides
  } as MediaAssetEntity
}

function harness(assets = repositoryStub<MediaAssetEntity>([video()])) {
  const jobs = repositoryStub<IngestJobEntity>()
  const registered: Array<Record<string, unknown>> = []

  return {
    assets,
    jobs,
    registered,
    runner: new IngestJobRunner(jobs as never),
    storage: { get: jest.fn(async () => Readable.from([Buffer.from('video-bytes')])) },
    media: {
      register: jest.fn(async (building: string, input: Record<string, unknown>) => {
        registered.push({ building, ...input })

        // Второй раз тот же кадр — дедупликация media-слоя по sha256.
        const seen = registered.filter(item => item.relativePath === input.relativePath).length > 1

        return { asset: { id: `frame-${registered.length}`, buildingId: building }, deduplicated: seen }
      })
    },
    preprocessQueue: { add: jest.fn(async () => undefined) }
  }
}

function bullJob(): Job<StageJobData> {
  return { data: { assetId }, attemptsMade: 0, opts: { attempts: 3 } } as Job<StageJobData>
}

describe('Video frames processor', () => {
  beforeAll(async () => {
    workdir = await mkdtemp(join(tmpdir(), 'oxkon-frames-test-'))
  })

  afterAll(async () => {
    await rm(workdir, { recursive: true, force: true })
  })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  test('keeps distinct frames, records the parent and the timecode, and starts their pipeline', async () => {
    const frames = [
      { filePath: await writeFrame('a-0.jpg', 0), timecodeMs: 0 },
      { filePath: await writeFrame('a-1.jpg', 1), timecodeMs: 2000 },
      { filePath: await writeFrame('a-2.jpg', 40), timecodeMs: 4000 }
    ]

    extractFrames.mockResolvedValue(frames)

    const h = harness()
    const processor = new FramesProcessor(
      h.runner,
      h.assets as never,
      h.storage as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await processor.process(bullJob())

    // Второй кадр — тот же сюжет, он схлопнулся; остались первый и сменивший сюжет третий.
    expect(h.media.register).toHaveBeenCalledTimes(2)
    expect(h.registered).toEqual([
      expect.objectContaining({
        building: buildingId,
        relativePath: 'Объект/Видео/VID_0007-t0s.jpg',
        mime: 'image/jpeg',
        kind: 'video_frame',
        parentAssetId: assetId,
        timecodeMs: 0
      }),
      expect.objectContaining({
        relativePath: 'Объект/Видео/VID_0007-t4s.jpg',
        kind: 'video_frame',
        parentAssetId: assetId,
        timecodeMs: 4000
      })
    ])

    // Кадры уходят в обычный фото-конвейер с самого начала.
    expect(h.preprocessQueue.add).toHaveBeenCalledTimes(2)
    expect((h.preprocessQueue.add as jest.Mock).mock.calls[0][2].jobId).toBe(
      buildJobId('frame-1', 'preprocess', promptVersionForStage('preprocess'))
    )

    expect(h.jobs.rows[0]).toMatchObject({ assetId, stage: 'frames', status: 'completed', attempts: 1 })
  })

  test('a frame already known to the media layer does not re-enter the pipeline', async () => {
    const frame = { filePath: await writeFrame('b-0.jpg', 0), timecodeMs: 0 }

    extractFrames.mockResolvedValue([frame])

    const h = harness()
    const processor = new FramesProcessor(
      h.runner,
      h.assets as never,
      h.storage as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await processor.process(bullJob())
    extractFrames.mockResolvedValue([{ ...frame, filePath: await writeFrame('b-0.jpg', 0) }])
    await processor.process(bullJob())

    expect(h.media.register).toHaveBeenCalledTimes(2)
    // Повтор стадии не оплачивает LLM второй раз за те же кадры.
    expect(h.preprocessQueue.add).toHaveBeenCalledTimes(1)
  })

  test('a video without frames completes without registering anything', async () => {
    extractFrames.mockResolvedValue([])

    const h = harness()
    const processor = new FramesProcessor(
      h.runner,
      h.assets as never,
      h.storage as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await processor.process(bullJob())

    expect(h.media.register).not.toHaveBeenCalled()
    expect(h.jobs.rows[0].status).toBe('completed')
  })

  test('a non-video asset fails the job for good', async () => {
    const h = harness(repositoryStub<MediaAssetEntity>([video({ kind: 'photo' })]))
    const processor = new FramesProcessor(
      h.runner,
      h.assets as never,
      h.storage as never,
      h.media as never,
      h.preprocessQueue as never
    )

    await expect(processor.process(bullJob())).rejects.toBeInstanceOf(UnrecoverableError)
    expect(h.jobs.rows[0].status).toBe('failed')
    expect(extractFrames).not.toHaveBeenCalled()
  })
})
