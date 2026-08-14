import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'

export const EXTRACTION_TYPES = ['media_classification', 'defect_extraction'] as const

export type ExtractionType = (typeof EXTRACTION_TYPES)[number]

export const REVIEW_STATUSES = ['pending_review', 'accepted', 'edited', 'rejected'] as const

export type ReviewStatus = (typeof REVIEW_STATUSES)[number]

/** numericTransformer превратил бы NULL в 0, а «уверенность неизвестна» — это не ноль. */
const nullableNumericTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null): number | null => (value === null ? null : Number(value))
}

@Entity({ name: 'extraction_results' })
@Index(['buildingId', 'reviewStatus'])
@Index(['assetId', 'type'])
export class ExtractionResultEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  assetId!: string

  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ enum: EXTRACTION_TYPES, example: 'defect_extraction' })
  @IsIn(EXTRACTION_TYPES)
  @Column({ type: 'varchar', length: 32 })
  type!: ExtractionType

  @ApiProperty({ description: 'Разобранный и провалидированный по JSON Schema ответ LLM' })
  @Type(() => Object)
  @Column({ type: 'jsonb' })
  payload!: Record<string, unknown>

  @ApiProperty({ required: false, nullable: true, example: 0.8 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  @Column({ type: 'numeric', precision: 4, scale: 3, nullable: true, transformer: nullableNumericTransformer })
  confidence!: number | null

  @ApiProperty({ example: '1.0.0', maxLength: 16 })
  @IsString()
  @Length(1, 16)
  @Column({ type: 'varchar', length: 16 })
  schemaVersion!: string

  @ApiProperty({ example: '1.0.0', maxLength: 16 })
  @IsString()
  @Length(1, 16)
  @Column({ type: 'varchar', length: 16 })
  promptVersion!: string

  @ApiProperty({ enum: REVIEW_STATUSES, example: 'pending_review' })
  @IsIn(REVIEW_STATUSES)
  @Column({ type: 'varchar', length: 16, default: 'pending_review' })
  reviewStatus!: ReviewStatus

  @ApiProperty({ required: false, nullable: true, description: 'Замечания self-check (этап 4)' })
  @IsOptional()
  @Type(() => Object)
  @Column({ type: 'jsonb', nullable: true })
  findings!: Record<string, unknown>[] | null
}
