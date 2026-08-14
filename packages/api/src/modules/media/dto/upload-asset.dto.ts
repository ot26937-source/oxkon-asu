import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsOptional, IsString, Length } from 'class-validator'

import { MEDIA_KINDS } from '../entities/media-asset.entity'
import type { MediaKind } from '../entities/media-asset.entity'

export class UploadAssetDto {
  @ApiProperty({ required: false, enum: MEDIA_KINDS, description: 'По умолчанию определяется по mime/расширению' })
  @IsOptional()
  @IsIn(MEDIA_KINDS)
  kind?: MediaKind

  @ApiProperty({ required: false, example: 'Фото/Фасад', maxLength: 1024 })
  @IsOptional()
  @IsString()
  @Length(1, 1024)
  folderPath?: string
}
