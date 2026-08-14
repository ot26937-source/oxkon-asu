import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsOptional } from 'class-validator'

import { EXTRACTION_TYPES, REVIEW_STATUSES } from '../entities/extraction-result.entity'
import type { ExtractionType, ReviewStatus } from '../entities/extraction-result.entity'

export class ListExtractionsQueryDto {
  @ApiProperty({ required: false, enum: REVIEW_STATUSES })
  @IsOptional()
  @IsIn(REVIEW_STATUSES)
  status?: ReviewStatus

  @ApiProperty({ required: false, enum: EXTRACTION_TYPES })
  @IsOptional()
  @IsIn(EXTRACTION_TYPES)
  type?: ExtractionType
}
