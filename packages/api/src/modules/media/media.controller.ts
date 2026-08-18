import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UploadedFiles,
  UseInterceptors
} from '@nestjs/common'
import { AnyFilesInterceptor, FileInterceptor } from '@nestjs/platform-express'
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface'
import { ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { AssetDetailDto, UploadResultDto } from './dto/asset-detail.dto'
import { ImportAssetsDto } from './dto/import-assets.dto'
import { ImportResultDto } from './dto/import-result.dto'
import { ListAssetsQueryDto } from './dto/list-assets-query.dto'
import { UploadAssetDto } from './dto/upload-asset.dto'
import { MediaAssetEntity, MEDIA_KINDS } from './entities/media-asset.entity'
import { decodeMultipartName } from './media.helpers'
import { MediaService } from './media.service'
import type { RegisterFileInput } from './media.service'

const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024

/** Файлы пишутся во временный каталог, в память целиком не читаются. */
const uploadOptions: MulterOptions = {
  dest: join(tmpdir(), 'oxkon-uploads'),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  preservePath: true
}

/**
 * relativePath приходит уже разобранным: разбирать нужно только имя из заголовка файла (busboy
 * читает его как latin1), а поля формы приезжают в UTF-8. Склейка разобранного имени с полем даёт
 * строку с кодовыми точками выше 0xFF, на которой decodeMultipartName сдаётся и имя остаётся мусором.
 */
const toRegisterInput = (file: Express.Multer.File, relativePath: string): RegisterFileInput => ({
  filePath: file.path,
  relativePath,
  mime: file.mimetype
})

@ApiTags('media')
@Controller('objects/:buildingId/assets')
export class ObjectAssetsController {
  constructor(private readonly mediaService: MediaService) {}

  @Post()
  @ApiOperation({ summary: 'Upload a single media asset' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: { type: 'string', enum: [...MEDIA_KINDS] },
        folderPath: { type: 'string' }
      }
    }
  })
  @ApiResponse({ status: 201, type: UploadResultDto })
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  async upload(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadAssetDto
  ): Promise<UploadResultDto> {
    if (!file) {
      throw new BadRequestException('File is required')
    }

    const originalName = decodeMultipartName(file.originalname)
    const relativePath = dto.folderPath ? `${dto.folderPath}/${originalName}` : originalName

    return this.mediaService.register(buildingId, { ...toRegisterInput(file, relativePath), kind: dto.kind })
  }

  @Post('import')
  @ApiOperation({ summary: 'Import a folder: files[] with relative paths and/or a zip archive' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
        paths: { type: 'array', items: { type: 'string' } }
      }
    }
  })
  @ApiResponse({ status: 201, type: ImportResultDto })
  @UseInterceptors(AnyFilesInterceptor(uploadOptions))
  async import(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Body() dto: ImportAssetsDto
  ): Promise<ImportResultDto> {
    if (!files || files.length === 0) {
      throw new BadRequestException('At least one file is required')
    }

    return this.mediaService.import(
      buildingId,
      files.map((file, index) => toRegisterInput(file, dto.paths?.[index] ?? decodeMultipartName(file.originalname)))
    )
  }

  @Get()
  @ApiOperation({ summary: 'List media assets of a building' })
  @ApiResponse({ status: 200, type: [MediaAssetEntity] })
  async list(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Query() query: ListAssetsQueryDto
  ): Promise<MediaAssetEntity[]> {
    return this.mediaService.list(buildingId, query)
  }
}

@ApiTags('media')
@Controller('assets')
export class AssetsController {
  constructor(private readonly mediaService: MediaService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get media asset metadata with presigned URLs' })
  @ApiResponse({ status: 200, type: AssetDetailDto })
  @ApiResponse({ status: 404, description: 'Media asset not found' })
  async findOne(@Param('id', new ParseUUIDPipe({ version: '7' })) id: string): Promise<AssetDetailDto> {
    return this.mediaService.getWithUrls(id)
  }
}
