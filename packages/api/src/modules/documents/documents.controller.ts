import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { BaseController } from '../../common/base.controller'
import { DocumentsService } from './documents.service'
import { CreateDocumentDto } from './dto/create-document.dto'
import { DocumentDto, DocumentJobCreatedDto } from './dto/document.dto'
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto'
import { PublishTemplateVersionDto } from './dto/publish-template-version.dto'
import { DocumentTemplateEntity } from './entities/document-template.entity'
import { TemplateVersionEntity } from './entities/template-version.entity'
import { DocumentTemplatesService, TemplateVersionsService } from './templates.service'

@ApiTags('documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({ summary: 'Queue a document render (mode=final requires an approved dataset version)' })
  @ApiResponse({ status: 202, type: DocumentJobCreatedDto })
  @ApiResponse({ status: 404, description: 'Template or dataset version not found' })
  @ApiResponse({ status: 409, description: 'mode=final по неутверждённой версии датасета' })
  async create(
    @Body() dto: CreateDocumentDto,
    @Headers('idempotency-key') idempotencyKey?: string
  ): Promise<DocumentJobCreatedDto> {
    return this.documentsService.create(dto, idempotencyKey ?? null)
  }

  @Get()
  @ApiOperation({ summary: 'Document generation history of a building' })
  @ApiResponse({ status: 200, type: [DocumentDto] })
  async list(@Query() query: ListDocumentsQueryDto): Promise<DocumentDto[]> {
    return this.documentsService.list(query.buildingId)
  }

  @Get(':id')
  @ApiOperation({ summary: 'Document status with presigned URLs of its artifacts' })
  @ApiResponse({ status: 200, type: DocumentDto })
  @ApiResponse({ status: 404, description: 'Document job not found' })
  async findOne(@Param('id', new ParseUUIDPipe({ version: '7' })) id: string): Promise<DocumentDto> {
    return this.documentsService.get(id)
  }
}

@ApiTags('documents')
@Controller('templates')
export class DocumentTemplatesController extends BaseController<DocumentTemplateEntity> {
  constructor(service: DocumentTemplatesService) {
    super(service)
  }
}

@ApiTags('documents')
@Controller('templates/:key/versions')
export class TemplateVersionsController {
  constructor(private readonly versionsService: TemplateVersionsService) {}

  @Get()
  @ApiOperation({ summary: 'List versions of a document template' })
  @ApiResponse({ status: 200, type: [TemplateVersionEntity] })
  @ApiResponse({ status: 404, description: 'Document template not found' })
  async list(@Param('key') key: string): Promise<TemplateVersionEntity[]> {
    return this.versionsService.list(key)
  }

  @Post()
  @ApiOperation({ summary: 'Publish a template version: bundle upload plus a smoke render on the golden dataset' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'version'],
      properties: {
        file: { type: 'string', format: 'binary' },
        version: { type: 'string', example: '0.1.0' },
        contextSchema: { type: 'string' },
        changelog: { type: 'string' }
      }
    }
  })
  @ApiResponse({ status: 201, type: TemplateVersionEntity })
  @ApiResponse({ status: 409, description: 'Версия уже опубликована' })
  @ApiResponse({ status: 422, description: 'Смоук-рендер шаблона не прошёл' })
  @UseInterceptors(FileInterceptor('file'))
  async publish(
    @Param('key') key: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: PublishTemplateVersionDto
  ): Promise<TemplateVersionEntity> {
    if (!file) {
      throw new BadRequestException('Template bundle file is required')
    }

    return this.versionsService.publish(key, file, dto)
  }
}
