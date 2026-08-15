import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'

import { InjectQueue, Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import type { Queue } from 'bullmq'
import type { Repository } from 'typeorm'

import { StorageService } from '../../../common/storage/storage.service'
import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { MediaService } from '../../media/media.service'
import { loadAsset } from '../asset-image'
import { IngestJobRunner } from '../ingest-job.runner'
import { QUEUE_BY_STAGE } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { enqueueStage, workerOptions } from '../queue.options'
import type { StageJobData } from '../queue.options'
import { dHash, extractFrames, selectDistinctFrames } from '../video-frames'
import type { VideoFrame } from '../video-frames'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

/**
 * Видео → кадры. Кадры становятся обычными ассетами (kind=video_frame) и уходят в тот же
 * фото-конвейер, что и снимки: с этого момента видео ничем не отличается от фотосъёмки.
 */
@Processor(QUEUE_BY_STAGE.frames, workerOptions())
export class FramesProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'frames'

  constructor(
    runner: IngestJobRunner,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    private readonly storage: StorageService,
    private readonly media: MediaService,
    @InjectQueue(QUEUE_BY_STAGE.preprocess) private readonly preprocessQueue: Queue<StageJobData>
  ) {
    super(runner)
  }

  protected async run(assetId: string): Promise<StageOutcome> {
    const asset = await loadAsset(this.assets, assetId)

    if (asset.kind !== 'video') {
      throw new UnrecoverableError(`Media asset ${assetId} is not a video (kind=${asset.kind})`)
    }

    const workdir = await mkdtemp(join(tmpdir(), 'oxkon-video-'))

    try {
      const videoPath = join(workdir, `source${extname(asset.originalName).toLowerCase()}`)

      // Видео льётся из S3 на диск потоком: часовая запись не должна оказаться в памяти.
      await pipeline(await this.storage.get(asset.s3KeyRaw), createWriteStream(videoPath))

      const framesDir = join(workdir, 'frames')

      await mkdir(framesDir)

      const frames = await extractFrames(videoPath, framesDir)
      const hashes: bigint[] = []

      // Последовательно и по путям файлов: буферы всех кадров сразу в памяти не нужны.
      for (const frame of frames) {
        hashes.push(await dHash(frame.filePath))
      }

      const kept = selectDistinctFrames(hashes)

      for (const index of kept) {
        await this.registerFrame(asset, frames[index])
      }

      this.logger.log(`Video ${assetId}: ${frames.length} frames cut, ${kept.length} kept after dHash dedup`)

      return {}
    } finally {
      await rm(workdir, { recursive: true, force: true })
    }
  }

  private async registerFrame(video: MediaAssetEntity, frame: VideoFrame): Promise<void> {
    const { asset, deduplicated } = await this.media.register(video.buildingId, {
      filePath: frame.filePath,
      relativePath: frameRelativePath(video, frame),
      mime: 'image/jpeg',
      kind: 'video_frame',
      parentAssetId: video.id,
      timecodeMs: frame.timecodeMs
    })

    // Кадр уже был зарегистрирован (повтор стадии на том же видео) — его конвейер
    // тоже уже запускали: повторная постановка означала бы новый вызов LLM за то же самое.
    if (!deduplicated) {
      await enqueueStage(this.preprocessQueue, 'preprocess', asset.id)
    }
  }
}

/** Кадр наследует папку видео: подсказка о происхождении нужна классификатору. */
function frameRelativePath(video: MediaAssetEntity, frame: VideoFrame): string {
  const name = `${basename(video.originalName, extname(video.originalName))}-t${frame.timecodeMs / 1000}s.jpg`

  return video.folderPath ? `${video.folderPath}/${name}` : name
}
