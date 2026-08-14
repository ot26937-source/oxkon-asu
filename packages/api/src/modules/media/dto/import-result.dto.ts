import { ApiProperty } from '@nestjs/swagger'

import { MEDIA_KINDS } from '../entities/media-asset.entity'
import type { MediaKind } from '../entities/media-asset.entity'

export class ImportedAssetDto {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ example: 'IMG_0042.JPG' })
  originalName!: string

  @ApiProperty({ required: false, nullable: true, example: 'Фото/Фасад' })
  folderPath!: string | null

  @ApiProperty({ enum: MEDIA_KINDS })
  kind!: MediaKind

  @ApiProperty({ description: 'true, если такое содержимое уже было загружено для этого здания' })
  deduplicated!: boolean
}

export class ImportResultDto {
  @ApiProperty({ format: 'uuid' })
  batchId!: string

  @ApiProperty({ type: () => [ImportedAssetDto] })
  assets!: ImportedAssetDto[]
}
