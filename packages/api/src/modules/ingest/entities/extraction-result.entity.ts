import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'

export const EXTRACTION_TYPES = [
  'media_classification',
  'defect_extraction',
  'passport_extraction',
  'section_draft'
] as const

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
// NULL в subjectKey Postgres считает уникальным, поэтому индекс не мешает записям по ассетам.
@Index(['buildingId', 'type', 'subjectKey'], { unique: true })
export class ExtractionResultEntity extends BaseUuidV7Entity {
  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'NULL у записей не по файлу' })
  @IsOptional()
  @IsString()
  @Column({ type: 'uuid', nullable: true })
  assetId!: string | null

  /**
   * Предмет записи, у которой нет файла-источника: черновик текста раздела адресуется
   * конструкцией датасета и её полем (constructions.foundations.description).
   * У извлечений из медиа — null: их предмет и есть assetId.
   */
  @ApiProperty({ required: false, nullable: true, example: 'constructions.foundations.description' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  @Column({ type: 'varchar', length: 128, nullable: true })
  subjectKey!: string | null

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

  /**
   * Payload после правки инженера (действие review edit). Хранится целиком, а не патчем:
   * повторные правки складываются без композиции патчей, а удаление ключа (null) не теряется.
   * Исходный ответ LLM остаётся в payload и не переписывается никогда.
   */
  @ApiProperty({ required: false, nullable: true, description: 'Payload после правки инженера' })
  @IsOptional()
  @Type(() => Object)
  @Column({ type: 'jsonb', nullable: true })
  reviewedPayload!: Record<string, unknown> | null

  @ApiProperty({ required: false, nullable: true, description: 'Комментарий ревьюера' })
  @IsOptional()
  @IsString()
  @Column({ type: 'text', nullable: true })
  reviewComment!: string | null

  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'Инженер из mock-auth (x-user-id)' })
  @IsOptional()
  @IsString()
  @Column({ type: 'uuid', nullable: true })
  reviewedBy!: string | null
}
