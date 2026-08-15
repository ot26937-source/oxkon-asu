import { createReadStream } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import sharp from 'sharp'
import type { Repository } from 'typeorm'
import { v7 as uuidv7 } from 'uuid'

import { StorageService } from '../../common/storage/storage.service'
import type { AssetDetailDto } from './dto/asset-detail.dto'
import type { ImportResultDto } from './dto/import-result.dto'
import type { ListAssetsQueryDto } from './dto/list-assets-query.dto'
import { MediaAssetEntity } from './entities/media-asset.entity'
import type { MediaKind } from './entities/media-asset.entity'
import {
  detectKind,
  hashFile,
  isImage,
  isZip,
  mimeFromFileName,
  previewKey,
  rawKey,
  splitRelativePath,
  workKey
} from './media.helpers'
import { extractZip } from './zip'

const PREVIEW_MAX_PX = 512
const WORK_MAX_PX = 1600

/** Postgres: нарушение уникального индекса (buildingId, sha256). */
const UNIQUE_VIOLATION = '23505'

function isUniqueViolation(error: unknown): boolean {
  const { code, driverError } = error as { code?: string; driverError?: { code?: string } }

  return code === UNIQUE_VIOLATION || driverError?.code === UNIQUE_VIOLATION
}

export interface RegisterFileInput {
  /** Временный файл на диске; удаляется сервисом после обработки. */
  filePath: string
  /** Имя файла, при импорте папки — относительный путь внутри неё. */
  relativePath: string
  mime: string
  kind?: MediaKind
  /** Производный ассет: кадр видео помнит родителя и свой таймкод, страница pdf — номер. */
  parentAssetId?: string
  timecodeMs?: number
  pageNumber?: number
}

export interface RegisterResult {
  asset: MediaAssetEntity
  deduplicated: boolean
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name)

  constructor(
    @InjectRepository(MediaAssetEntity) private readonly repository: Repository<MediaAssetEntity>,
    private readonly storage: StorageService
  ) {}

  async register(buildingId: string, input: RegisterFileInput): Promise<RegisterResult> {
    try {
      const { folderPath, originalName } = splitRelativePath(input.relativePath)
      const sha256 = await hashFile(input.filePath)
      const existing = await this.repository.findOne({ where: { buildingId, sha256 } })

      if (existing) {
        return { asset: existing, deduplicated: true }
      }

      const bytes = (await stat(input.filePath)).size
      const s3KeyRaw = rawKey(buildingId, sha256, originalName)

      await this.storage.put(s3KeyRaw, createReadStream(input.filePath), input.mime, bytes)

      const asset = this.repository.create({
        buildingId,
        kind: input.kind ?? detectKind(input.mime, originalName),
        originalName,
        folderPath,
        sha256,
        mime: input.mime,
        bytes,
        s3KeyRaw,
        status: 'registered',
        parentAssetId: input.parentAssetId ?? null,
        timecodeMs: input.timecodeMs ?? null,
        pageNumber: input.pageNumber ?? null
      })

      if (isImage(input.mime, originalName)) {
        try {
          Object.assign(asset, await this.buildImageDerivatives(buildingId, sha256, input.filePath))
          asset.status = 'processed'
        } catch (error) {
          asset.status = 'failed'
          asset.error = (error as Error).message
          this.logger.warn(`Preview generation failed for ${originalName}: ${asset.error}`)
        }
      }

      try {
        return { asset: await this.repository.save(asset), deduplicated: false }
      } catch (error) {
        // Тот же файл успел зарегистрировать параллельный запрос.
        const concurrent = isUniqueViolation(error)
          ? await this.repository.findOne({ where: { buildingId, sha256 } })
          : null

        if (!concurrent) {
          throw error
        }

        return { asset: concurrent, deduplicated: true }
      }
    } finally {
      await rm(input.filePath, { force: true })
    }
  }

  async import(buildingId: string, files: RegisterFileInput[]): Promise<ImportResultDto> {
    const extractDirs: string[] = []

    try {
      const assets: ImportResultDto['assets'] = []

      for (const file of files) {
        if (isZip(file.mime, file.relativePath)) {
          const extractDir = join(tmpdir(), `oxkon-zip-${uuidv7()}`)

          extractDirs.push(extractDir)

          for (const entry of await extractZip(file.filePath, extractDir)) {
            assets.push(
              await this.registerImported(buildingId, {
                filePath: entry.filePath,
                relativePath: entry.relativePath,
                mime: mimeFromFileName(entry.relativePath)
              })
            )
          }

          await rm(file.filePath, { force: true })
        } else {
          assets.push(await this.registerImported(buildingId, file))
        }
      }

      return { batchId: uuidv7(), assets }
    } finally {
      await Promise.all(extractDirs.map(dir => rm(dir, { recursive: true, force: true })))
    }
  }

  async list(buildingId: string, query: ListAssetsQueryDto): Promise<MediaAssetEntity[]> {
    return this.repository.find({
      where: {
        buildingId,
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.status ? { status: query.status } : {})
      },
      order: { createdAt: 'ASC' }
    })
  }

  async getWithUrls(id: string): Promise<AssetDetailDto> {
    const asset = await this.repository.findOne({ where: { id } })

    if (!asset) {
      throw new NotFoundException(`Media asset with id ${id} not found`)
    }

    return {
      asset,
      rawUrl: await this.storage.presignedGetUrl(asset.s3KeyRaw),
      previewUrl: asset.s3KeyPreview ? await this.storage.presignedGetUrl(asset.s3KeyPreview) : null
    }
  }

  private async registerImported(buildingId: string, input: RegisterFileInput) {
    const { asset, deduplicated } = await this.register(buildingId, input)

    return {
      id: asset.id,
      originalName: asset.originalName,
      folderPath: asset.folderPath,
      kind: asset.kind,
      deduplicated
    }
  }

  private async buildImageDerivatives(buildingId: string, sha256: string, filePath: string) {
    const metadata = await sharp(filePath).metadata()

    const preview = await sharp(filePath)
      .rotate()
      .resize({ width: PREVIEW_MAX_PX, height: PREVIEW_MAX_PX, fit: 'inside', withoutEnlargement: true })
      .webp()
      .toBuffer()

    const work = await sharp(filePath)
      .rotate()
      .resize({ width: WORK_MAX_PX, height: WORK_MAX_PX, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer()

    const s3KeyPreview = previewKey(buildingId, sha256)
    const s3KeyWork = workKey(buildingId, sha256)

    await this.storage.put(s3KeyPreview, preview, 'image/webp', preview.length)
    await this.storage.put(s3KeyWork, work, 'image/jpeg', work.length)

    return {
      s3KeyPreview,
      s3KeyWork,
      width: metadata.width ?? null,
      height: metadata.height ?? null
    }
  }
}
