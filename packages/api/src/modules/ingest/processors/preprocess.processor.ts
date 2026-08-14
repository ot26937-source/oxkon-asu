import { InjectQueue, Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import type { Queue } from 'bullmq'
import exifr from 'exifr'
import type { Repository } from 'typeorm'

import { StorageService } from '../../../common/storage/storage.service'
import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { loadAsset } from '../asset-image'
import { IngestJobRunner } from '../ingest-job.runner'
import { QUEUE_BY_STAGE } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { enqueueStage, workerOptions } from '../queue.options'
import type { StageJobData } from '../queue.options'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

const EXIF_TAGS = [
  'Make',
  'Model',
  'LensModel',
  'DateTimeOriginal',
  'CreateDate',
  'ModifyDate',
  'Orientation',
  'ExposureTime',
  'FNumber',
  'ISO',
  'FocalLength',
  'ExifImageWidth',
  'ExifImageHeight',
  'GPSLatitude',
  'GPSLongitude'
]

/** EXIF читаем из оригинала: рабочая копия пересобрана sharp и метаданных не содержит. */
async function readExif(buffer: Buffer): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await exifr.parse(buffer, EXIF_TAGS)

    return parsed ? (JSON.parse(JSON.stringify(parsed)) as Record<string, unknown>) : null
  } catch {
    return null
  }
}

@Processor(QUEUE_BY_STAGE.preprocess, workerOptions())
export class PreprocessProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'preprocess'

  constructor(
    runner: IngestJobRunner,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    private readonly storage: StorageService,
    @InjectQueue(QUEUE_BY_STAGE.classify) private readonly classifyQueue: Queue<StageJobData>
  ) {
    super(runner)
  }

  protected async run(assetId: string): Promise<StageOutcome> {
    const asset = await loadAsset(this.assets, assetId)

    // Наличие рабочей копии — признак изображения; для прочих файлов конвейер не запускается.
    if (!asset.s3KeyWork) {
      throw new UnrecoverableError(`Media asset ${assetId} has no work copy`)
    }

    asset.exif = await readExif(await this.storage.getBuffer(asset.s3KeyRaw))
    await this.assets.save(asset)

    await enqueueStage(this.classifyQueue, 'classify', assetId)

    return {}
  }
}
