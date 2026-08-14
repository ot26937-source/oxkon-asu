import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsOptional } from 'class-validator'

import { MEDIA_KINDS, MEDIA_STATUSES } from '../entities/media-asset.entity'
import type { MediaKind, MediaStatus } from '../entities/media-asset.entity'

export class ListAssetsQueryDto {
  @ApiProperty({ required: false, enum: MEDIA_KINDS })
  @IsOptional()
  @IsIn(MEDIA_KINDS)
  kind?: MediaKind

  @ApiProperty({ required: false, enum: MEDIA_STATUSES })
  @IsOptional()
  @IsIn(MEDIA_STATUSES)
  status?: MediaStatus
}
