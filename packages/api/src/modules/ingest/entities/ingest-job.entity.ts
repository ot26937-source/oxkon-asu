import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'
import { INGEST_STAGES } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'

export const INGEST_JOB_STATUSES = ['queued', 'running', 'completed', 'failed'] as const

export type IngestJobStatus = (typeof INGEST_JOB_STATUSES)[number]

@Entity({ name: 'ingest_jobs' })
@Index(['assetId', 'stage', 'pipelineVersion', 'promptVersion'], { unique: true })
export class IngestJobEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  assetId!: string

  @ApiProperty({ enum: INGEST_STAGES, example: 'classify' })
  @IsIn(INGEST_STAGES)
  @Column({ type: 'varchar', length: 32 })
  stage!: IngestStage

  @ApiProperty({ enum: INGEST_JOB_STATUSES, example: 'queued' })
  @IsIn(INGEST_JOB_STATUSES)
  @Column({ type: 'varchar', length: 16, default: 'queued' })
  status!: IngestJobStatus

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  @Column({ type: 'int', default: 0 })
  attempts!: number

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @Column({ type: 'text', nullable: true })
  error!: string | null

  @ApiProperty({ example: '1.0.0', maxLength: 16 })
  @IsString()
  @Length(1, 16)
  @Column({ type: 'varchar', length: 16 })
  pipelineVersion!: string

  @ApiProperty({ example: '1.0.0', maxLength: 16, description: '"none" для стадий без LLM' })
  @IsString()
  @Length(1, 16)
  @Column({ type: 'varchar', length: 16 })
  promptVersion!: string

  @ApiProperty({ required: false, nullable: true, maxLength: 512, description: 'Лог вызова LLM в MinIO' })
  @IsOptional()
  @IsString()
  @Length(1, 512)
  @Column({ type: 'varchar', length: 512, nullable: true })
  llmLogS3Key!: string | null

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  @IsOptional()
  @Column({ type: 'timestamptz', nullable: true })
  startedAt!: Date | null

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  @IsOptional()
  @Column({ type: 'timestamptz', nullable: true })
  finishedAt!: Date | null
}
