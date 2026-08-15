import { createHash } from 'node:crypto'
import { extname } from 'node:path'

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'

import { BaseService } from '../../common/base.service'
import { StorageService } from '../../common/storage/storage.service'
import { DocumentRenderClient, RenderRejectedError } from './doc-render.client'
import { SMOKE_DATASET_S3_KEY } from './documents.constants'
import type { PublishTemplateVersionDto } from './dto/publish-template-version.dto'
import { DocumentTemplateEntity } from './entities/document-template.entity'
import { TemplateVersionEntity } from './entities/template-version.entity'

const BUNDLE_MIME: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.zip': 'application/zip'
}

@Injectable()
export class DocumentTemplatesService extends BaseService<DocumentTemplateEntity> {
  constructor(@InjectRepository(DocumentTemplateEntity) repository: Repository<DocumentTemplateEntity>) {
    super(repository)
  }
}

@Injectable()
export class TemplateVersionsService {
  constructor(
    @InjectRepository(DocumentTemplateEntity) private readonly templates: Repository<DocumentTemplateEntity>,
    @InjectRepository(TemplateVersionEntity) private readonly versions: Repository<TemplateVersionEntity>,
    private readonly storage: StorageService,
    private readonly docRender: DocumentRenderClient
  ) {}

  async list(key: string): Promise<TemplateVersionEntity[]> {
    const template = await this.findTemplate(key)

    return this.versions.find({ where: { templateId: template.id }, order: { createdAt: 'ASC' } })
  }

  /**
   * Публикация версии: бандл в MinIO → пробный рендер golden-датасета → строка версии.
   * Заведомо битый шаблон (не читается, ошибка jinja, нет main.docx в бандле) не доходит
   * до реестра: doc-render отвечает 422, и версия не создаётся.
   */
  async publish(
    key: string,
    file: Express.Multer.File,
    dto: PublishTemplateVersionDto
  ): Promise<TemplateVersionEntity> {
    const template = await this.findTemplate(key)
    const extension = extname(file.originalname).toLowerCase()

    if (!BUNDLE_MIME[extension]) {
      throw new BadRequestException('Template bundle must be a .docx file or a .zip bundle containing main.docx')
    }

    if (await this.versions.findOne({ where: { templateId: template.id, version: dto.version } })) {
      throw new ConflictException(`Template "${key}" already has version ${dto.version}: versions are immutable`)
    }

    const contextSchema = parseContextSchema(dto.contextSchema)

    if (!(await this.storage.exists(SMOKE_DATASET_S3_KEY))) {
      throw new UnprocessableEntityException(
        `Smoke render is impossible: golden dataset ${SMOKE_DATASET_S3_KEY} is missing in the bucket`
      )
    }

    const s3Bundle = `templates/${key}/${dto.version}/${extension === '.zip' ? 'bundle.zip' : 'main.docx'}`

    await this.storage.put(s3Bundle, file.buffer, BUNDLE_MIME[extension], file.size)

    try {
      await this.docRender.render({
        // Смоук-ключ по содержимому бандла: пере-загрузка того же файла переиспользует
        // готовый результат, а изменённый бандл всегда рендерится заново.
        renderKey: `smoke.${bundleFingerprint(file.buffer)}`,
        template: { s3Bundle },
        dataset: { s3Key: SMOKE_DATASET_S3_KEY },
        // draft: пустые фотослоты golden-датасета не должны блокировать публикацию —
        // проверяется читаемость шаблона и его разметка, а не полнота чужих данных.
        options: { mode: 'draft' }
      })
    } catch (error) {
      if (error instanceof RenderRejectedError) {
        throw new UnprocessableEntityException(`Smoke render failed, version not published: ${error.message}`)
      }

      throw error
    }

    return this.versions.save(
      this.versions.create({
        templateId: template.id,
        version: dto.version,
        status: 'active',
        s3Bundle,
        contextSchema,
        changelog: dto.changelog ?? null
      })
    )
  }

  private async findTemplate(key: string): Promise<DocumentTemplateEntity> {
    const template = await this.templates.findOne({ where: { key } })

    if (!template) {
      throw new NotFoundException(`Document template "${key}" not found`)
    }

    return template
  }
}

function parseContextSchema(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) {
    return null
  }

  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch (error) {
    throw new BadRequestException(`contextSchema is not valid JSON: ${(error as Error).message}`)
  }
}

function bundleFingerprint(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 32)
}
