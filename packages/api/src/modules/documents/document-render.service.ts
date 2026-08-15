import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { StorageService } from '../../common/storage/storage.service'
import { DatasetService } from '../dataset/dataset.service'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { DocumentRenderClient, RenderRejectedError } from './doc-render.client'
import type { RenderArtifact, RenderRequest } from './doc-render.client'
import { DocumentArtifactEntity } from './entities/document-artifact.entity'
import { DocumentJobEntity } from './entities/document-job.entity'
import { TemplateVersionEntity } from './entities/template-version.entity'

const ERROR_MAX_LENGTH = 2000

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

interface DatasetPhoto {
  id: number
  asset_id?: string
}

/**
 * Работа воркера по одному заданию: датасет в MinIO → фотоматериалы → doc-render → артефакты.
 * Вынесена из процессора, чтобы прогоняться и без Redis (процессор поднимается только в роли worker).
 */
@Injectable()
export class DocumentRenderService {
  private readonly logger = new Logger(DocumentRenderService.name)

  constructor(
    @InjectRepository(DocumentJobEntity) private readonly jobs: Repository<DocumentJobEntity>,
    @InjectRepository(DocumentArtifactEntity) private readonly artifacts: Repository<DocumentArtifactEntity>,
    @InjectRepository(TemplateVersionEntity) private readonly versions: Repository<TemplateVersionEntity>,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    private readonly datasetService: DatasetService,
    private readonly storage: StorageService,
    private readonly docRender: DocumentRenderClient
  ) {}

  /** finalAttempt=false — попытки ещё остались, задание вернётся в очередь по backoff. */
  async run(documentJobId: string, finalAttempt: boolean): Promise<void> {
    const job = await this.jobs.findOne({ where: { id: documentJobId } })

    if (!job) {
      throw new UnrecoverableError(`Document job ${documentJobId} not found`)
    }

    // Джоба с тем же renderKey могла дойти до воркера повторно: готовое не пересобирается.
    if (job.status === 'completed') {
      return
    }

    job.status = 'running'
    job.error = null
    await this.jobs.save(job)

    try {
      const response = await this.docRender.render(await this.buildRequest(job))

      await this.saveArtifacts(job.id, response.artifacts)

      job.status = 'completed'
      // Версия шаблона в реестре может отсутствовать (шаблон из образа), поэтому чем именно
      // собран документ, фиксирует сам doc-render — хэшом файла, который он взял в работу.
      job.templateSha256 = response.template?.sha256 ?? null
      job.warnings = response.warnings.length > 0 ? response.warnings : null
      await this.jobs.save(job)
    } catch (error) {
      const message = (error as Error).message
      // Отказ doc-render детерминирован (неполный датасет, битый шаблон, дыры вместо фото).
      const rejected = error instanceof RenderRejectedError

      job.status = rejected || finalAttempt ? 'failed' : 'queued'
      job.error = message.slice(0, ERROR_MAX_LENGTH)
      await this.jobs.save(job)

      this.logger.warn(`Render of document job ${job.id} failed (final=${rejected || finalAttempt}): ${message}`)

      throw rejected ? new UnrecoverableError(message) : error
    }
  }

  private async buildRequest(job: DocumentJobEntity): Promise<RenderRequest> {
    const dataset = await this.datasetService.find(job.buildingId, job.datasetVersion)
    const body = Buffer.from(JSON.stringify(dataset.data))
    // Версия датасета неизменяема, поэтому ключ стабилен: повторный рендер не плодит выгрузок.
    const s3Key = `datasets/${job.buildingId}/v${dataset.version}.json`

    await this.storage.put(s3Key, body, 'application/json', body.length)

    const templateVersion = job.templateVersionId
      ? await this.versions.findOne({ where: { id: job.templateVersionId } })
      : null

    if (job.templateVersionId && !templateVersion) {
      throw new UnrecoverableError(`Template version ${job.templateVersionId} not found`)
    }

    const photos = await this.resolvePhotos(dataset.data)

    return {
      renderKey: job.renderKey,
      ...(templateVersion ? { template: { s3Bundle: templateVersion.s3Bundle } } : {}),
      dataset: { s3Key },
      ...(photos.length > 0 ? { photos } : {}),
      options: { ...(job.options ?? {}), mode: job.mode }
    }
  }

  /**
   * Сопоставление photos[] датасета с рабочими копиями ассетов по asset_id. asset_id — свободная
   * строка схемы (в golden-наборе это готовый ключ MinIO), поэтому в таблицу ассетов идут только
   * значения-uuid, остальные doc-render разрешает сам.
   */
  private async resolvePhotos(data: Record<string, unknown>): Promise<{ id: number; s3Key: string }[]> {
    const photos = (Array.isArray(data.photos) ? data.photos : []) as DatasetPhoto[]
    const assetIds = photos.map(photo => photo.asset_id).filter((id): id is string => !!id && UUID_PATTERN.test(id))

    if (assetIds.length === 0) {
      return []
    }

    const assets = await this.assets.find({ where: { id: In(assetIds) }, select: ['id', 's3KeyWork'] })
    const workKeys = new Map(assets.map(asset => [asset.id, asset.s3KeyWork]))

    return photos.flatMap(photo => {
      const s3Key = photo.asset_id ? workKeys.get(photo.asset_id) : null

      return s3Key ? [{ id: photo.id, s3Key }] : []
    })
  }

  /** Перезапуск задания переписывает его артефакты, а не добавляет вторые. */
  private async saveArtifacts(jobId: string, artifacts: RenderArtifact[]): Promise<void> {
    await this.artifacts.delete({ jobId })
    await this.artifacts.save(
      artifacts.map(artifact =>
        this.artifacts.create({
          jobId,
          type: artifact.type,
          s3Key: artifact.s3Key,
          sha256: artifact.sha256,
          bytes: artifact.bytes
        })
      )
    )
  }
}
