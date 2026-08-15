import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'

export const DOCUMENT_MODES = ['draft', 'final'] as const

export type DocumentMode = (typeof DOCUMENT_MODES)[number]

export const DOCUMENT_JOB_STATUSES = ['queued', 'running', 'completed', 'failed'] as const

export type DocumentJobStatus = (typeof DOCUMENT_JOB_STATUSES)[number]

/**
 * Задание на генерацию. Версии шаблона и датасета запинены в строке, а renderKey
 * (хэш этих версий, режима и опций) уникален — повторный запрос с тем же входом
 * возвращает это же задание, а не запускает вторую генерацию.
 */
@Entity({ name: 'document_jobs' })
@Index(['renderKey'], { unique: true })
@Index(['idempotencyKey'], { unique: true })
export class DocumentJobEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'null — шаблон из образа doc-render' })
  @IsOptional()
  @IsString()
  @Column({ type: 'uuid', nullable: true })
  templateVersionId!: string | null

  @ApiProperty({
    required: false,
    nullable: true,
    maxLength: 64,
    description: 'sha256 файла шаблона, которым doc-render фактически собрал документ'
  })
  @IsOptional()
  @IsString()
  @Length(64, 64)
  @Column({ type: 'varchar', length: 64, nullable: true })
  templateSha256!: string | null

  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(1)
  @Column({ type: 'int' })
  datasetVersion!: number

  @ApiProperty({ enum: DOCUMENT_MODES, example: 'final' })
  @IsIn(DOCUMENT_MODES)
  @Column({ type: 'varchar', length: 16 })
  mode!: DocumentMode

  @ApiProperty({ example: 'doc.1f0c…', maxLength: 128 })
  @IsString()
  @Length(1, 128)
  @Column({ type: 'varchar', length: 128 })
  renderKey!: string

  @ApiProperty({ enum: DOCUMENT_JOB_STATUSES, example: 'queued' })
  @IsIn(DOCUMENT_JOB_STATUSES)
  @Column({ type: 'varchar', length: 16, default: 'queued' })
  status!: DocumentJobStatus

  @ApiProperty({ required: false, nullable: true, description: 'Опции рендера, переданные doc-render' })
  @IsOptional()
  @Type(() => Object)
  @Column({ type: 'jsonb', nullable: true })
  options!: Record<string, unknown> | null

  @ApiProperty({ required: false, nullable: true, type: [String], description: 'Предупреждения doc-render' })
  @IsOptional()
  @Type(() => Object)
  @Column({ type: 'jsonb', nullable: true })
  warnings!: string[] | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @Column({ type: 'text', nullable: true })
  error!: string | null

  @ApiProperty({ required: false, nullable: true, maxLength: 128, description: 'Заголовок Idempotency-Key' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  @Column({ type: 'varchar', length: 128, nullable: true })
  idempotencyKey!: string | null
}
