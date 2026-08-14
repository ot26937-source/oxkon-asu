import { ApiProperty } from '@nestjs/swagger'

import { MediaAssetEntity } from '../entities/media-asset.entity'

export class AssetDetailDto {
  @ApiProperty({ type: () => MediaAssetEntity })
  asset!: MediaAssetEntity

  @ApiProperty({ description: 'Presigned URL на оригинал' })
  rawUrl!: string

  @ApiProperty({ required: false, nullable: true, description: 'Presigned URL на превью' })
  previewUrl!: string | null
}

export class UploadResultDto {
  @ApiProperty({ type: () => MediaAssetEntity })
  asset!: MediaAssetEntity

  @ApiProperty({ description: 'true, если такое содержимое уже было загружено для этого здания' })
  deduplicated!: boolean
}
