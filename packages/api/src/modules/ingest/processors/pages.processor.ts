import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'

import { InjectQueue, Processor } from '@nestjs/bullmq'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import type { Repository } from 'typeorm'

import { MediaAssetEntity } from '../../media/entities/media-asset.entity'
import { MediaService } from '../../media/media.service'
import { extractZip } from '../../media/zip'
import { loadAsset } from '../asset-image'
import { IngestJobRunner } from '../ingest-job.runner'
import { QUEUE_BY_STAGE } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'
import { PdfPagesClient } from '../pdf-pages.client'
import { enqueueStage, workerOptions } from '../queue.options'
import type { StageJobData } from '../queue.options'
import { IngestStageProcessor } from './stage.processor'
import type { StageOutcome } from './stage.processor'

/**
 * Скан PDF → страницы-картинки. Страницы становятся обычными ассетами (kind=pdf_page)
 * и уходят в тот же фото-конвейер, что и снимки: классификатор сам отличит страницу
 * паспорта от прочего, а passport-стадия прочитает её поля.
 */
@Processor(QUEUE_BY_STAGE.pages, workerOptions())
export class PagesProcessor extends IngestStageProcessor {
  protected readonly stage: IngestStage = 'pages'

  constructor(
    runner: IngestJobRunner,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    private readonly pages: PdfPagesClient,
    private readonly media: MediaService,
    @InjectQueue(QUEUE_BY_STAGE.preprocess) private readonly preprocessQueue: Queue<StageJobData>
  ) {
    super(runner)
  }

  protected async run(assetId: string): Promise<StageOutcome> {
    const asset = await loadAsset(this.assets, assetId)
    const workdir = await mkdtemp(join(tmpdir(), 'oxkon-pdf-'))

    try {
      const archivePath = join(workdir, 'pages.zip')

      await this.pages.download(asset.s3KeyRaw, asset.originalName, archivePath)

      // Имена в архиве нумерованные (page-0001.jpg), поэтому порядок восстанавливается сортировкой.
      const entries = (await extractZip(archivePath, join(workdir, 'pages'))).sort((left, right) =>
        left.relativePath.localeCompare(right.relativePath)
      )

      for (const [index, entry] of entries.entries()) {
        await this.registerPage(asset, entry.filePath, index + 1)
      }

      this.logger.log(`Document ${assetId}: ${entries.length} page(s) rasterized into the photo pipeline`)

      return {}
    } finally {
      await rm(workdir, { recursive: true, force: true })
    }
  }

  private async registerPage(document: MediaAssetEntity, filePath: string, pageNumber: number): Promise<void> {
    const { asset, deduplicated } = await this.media.register(document.buildingId, {
      filePath,
      relativePath: pageRelativePath(document, pageNumber),
      mime: 'image/jpeg',
      kind: 'pdf_page',
      parentAssetId: document.id,
      pageNumber
    })

    // Страница уже зарегистрирована (повтор стадии на том же документе) — её конвейер
    // тоже уже запускали: повторная постановка означала бы новый вызов LLM за то же самое.
    if (!deduplicated) {
      await enqueueStage(this.preprocessQueue, 'preprocess', asset.id)
    }
  }
}

/** Страница наследует папку документа: подсказка о происхождении нужна классификатору. */
function pageRelativePath(document: MediaAssetEntity, pageNumber: number): string {
  const name = `${basename(document.originalName, extname(document.originalName))}-p${pageNumber}.jpg`

  return document.folderPath ? `${document.folderPath}/${name}` : name
}
