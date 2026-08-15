import { InjectQueue } from '@nestjs/bullmq'
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import type { Repository } from 'typeorm'

import { StorageService } from '../../common/storage/storage.service'
import { DatasetService } from '../dataset/dataset.service'
import { DOCUMENT_RENDER_QUEUE, buildRenderKey, renderJobOptions } from './documents.constants'
import type { RenderJobData } from './documents.constants'
import type { CreateDocumentDto } from './dto/create-document.dto'
import type { DocumentDto, DocumentJobCreatedDto } from './dto/document.dto'
import { DocumentArtifactEntity } from './entities/document-artifact.entity'
import { DocumentJobEntity } from './entities/document-job.entity'
import { DocumentTemplateEntity } from './entities/document-template.entity'
import { TemplateVersionEntity } from './entities/template-version.entity'

/** Postgres: нарушение уникального индекса (renderKey или idempotencyKey). */
const UNIQUE_VIOLATION = '23505'

function isUniqueViolation(error: unknown): boolean {
  const { code, driverError } = error as { code?: string; driverError?: { code?: string } }

  return code === UNIQUE_VIOLATION || driverError?.code === UNIQUE_VIOLATION
}

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(DocumentJobEntity) private readonly jobs: Repository<DocumentJobEntity>,
    @InjectRepository(DocumentArtifactEntity) private readonly artifacts: Repository<DocumentArtifactEntity>,
    @InjectRepository(DocumentTemplateEntity) private readonly templates: Repository<DocumentTemplateEntity>,
    @InjectRepository(TemplateVersionEntity) private readonly versions: Repository<TemplateVersionEntity>,
    private readonly datasetService: DatasetService,
    private readonly storage: StorageService,
    @InjectQueue(DOCUMENT_RENDER_QUEUE) private readonly queue: Queue<RenderJobData>
  ) {}

  /**
   * Постановка генерации. Версии шаблона и датасета пинятся здесь, а не в воркере:
   * задание должно описывать ровно тот вход, по которому считался renderKey.
   */
  async create(dto: CreateDocumentDto, idempotencyKey: string | null): Promise<DocumentJobCreatedDto> {
    const templateVersion = await this.resolveTemplateVersion(dto.templateKey, dto.templateVersion)
    const dataset = await this.datasetService.find(dto.buildingId, dto.datasetVersion)

    // Чистовик — документ, за который отвечает инженер: он собирается только по утверждённой версии.
    if (dto.mode === 'final' && dataset.status !== 'approved') {
      throw new ConflictException(
        `Dataset version ${dataset.version} of building ${dto.buildingId} has status "${dataset.status}": ` +
          'mode=final requires an approved dataset version'
      )
    }

    if (idempotencyKey) {
      const seen = await this.jobs.findOne({ where: { idempotencyKey } })

      if (seen) {
        return { documentJobId: seen.id, status: seen.status }
      }
    }

    const renderKey = buildRenderKey({
      buildingId: dto.buildingId,
      templateVersionId: templateVersion?.id ?? null,
      datasetVersion: dataset.version,
      mode: dto.mode,
      options: dto.options ?? null
    })

    const existing = await this.jobs.findOne({ where: { renderKey } })

    // Тот же вход — тот же документ: вторая генерация не запускается.
    if (existing) {
      return { documentJobId: existing.id, status: existing.status }
    }

    let job: DocumentJobEntity

    try {
      job = await this.jobs.save(
        this.jobs.create({
          buildingId: dto.buildingId,
          templateVersionId: templateVersion?.id ?? null,
          datasetVersion: dataset.version,
          mode: dto.mode,
          renderKey,
          status: 'queued',
          options: dto.options ?? null,
          idempotencyKey
        })
      )
    } catch (error) {
      // Ту же генерацию успел поставить параллельный запрос.
      const concurrent = isUniqueViolation(error) ? await this.findConcurrent(renderKey, idempotencyKey) : null

      if (!concurrent) {
        throw error
      }

      return { documentJobId: concurrent.id, status: concurrent.status }
    }

    await this.queue.add('render', { documentJobId: job.id }, renderJobOptions(renderKey))

    return { documentJobId: job.id, status: job.status }
  }

  async get(id: string): Promise<DocumentDto> {
    const job = await this.jobs.findOne({ where: { id } })

    if (!job) {
      throw new NotFoundException(`Document job with id ${id} not found`)
    }

    return this.toDto(job)
  }

  async list(buildingId: string): Promise<DocumentDto[]> {
    const jobs = await this.jobs.find({ where: { buildingId }, order: { createdAt: 'DESC' } })

    return Promise.all(jobs.map(job => this.toDto(job)))
  }

  /** Версия не задана — последняя активная; реестр пуст → шаблон, вшитый в образ doc-render. */
  private async resolveTemplateVersion(key: string, version?: string): Promise<TemplateVersionEntity | null> {
    const template = await this.templates.findOne({ where: { key } })

    if (!template) {
      throw new NotFoundException(`Document template "${key}" not found`)
    }

    if (version) {
      const pinned = await this.versions.findOne({ where: { templateId: template.id, version } })

      if (!pinned) {
        throw new NotFoundException(`Document template "${key}" has no version ${version}`)
      }

      return pinned
    }

    return this.versions.findOne({
      where: { templateId: template.id, status: 'active' },
      order: { createdAt: 'DESC' }
    })
  }

  private async findConcurrent(renderKey: string, idempotencyKey: string | null): Promise<DocumentJobEntity | null> {
    return this.jobs.findOne({
      where: idempotencyKey ? [{ renderKey }, { idempotencyKey }] : { renderKey }
    })
  }

  private async toDto(job: DocumentJobEntity): Promise<DocumentDto> {
    const [artifacts, templateVersion] = await Promise.all([
      this.artifacts.find({ where: { jobId: job.id }, order: { type: 'ASC' } }),
      job.templateVersionId ? this.versions.findOne({ where: { id: job.templateVersionId } }) : null
    ])

    return {
      id: job.id,
      buildingId: job.buildingId,
      status: job.status,
      mode: job.mode,
      templateVersion: templateVersion?.version ?? null,
      templateSha256: job.templateSha256,
      datasetVersion: job.datasetVersion,
      artifacts: await Promise.all(
        artifacts.map(async artifact => ({
          type: artifact.type,
          presignedUrl: await this.storage.presignedGetUrl(artifact.s3Key),
          sha256: artifact.sha256,
          bytes: artifact.bytes
        }))
      ),
      error: job.error,
      warnings: job.warnings,
      createdAt: job.createdAt
    }
  }
}
