import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'
import type { Provenance } from '../provenance'

export const DATASET_STATUSES = ['draft', 'approved'] as const

export type DatasetStatus = (typeof DATASET_STATUSES)[number]

/**
 * Версия датасета объекта — неизменяемый снапшот (insert-only): правка = новая версия.
 * Единственное допустимое изменение строки — перевод draft → approved, сами данные
 * не меняются никогда, иначе утверждённый документ перестал бы быть воспроизводимым.
 */
@Entity({ name: 'object_datasets' })
@Index(['buildingId', 'version'], { unique: true })
export class ObjectDatasetEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Column({ type: 'int' })
  version!: number

  @ApiProperty({ enum: DATASET_STATUSES, example: 'draft' })
  @IsIn(DATASET_STATUSES)
  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status!: DatasetStatus

  @ApiProperty({ example: '0.1.0', maxLength: 16 })
  @IsString()
  @Length(1, 16)
  @Column({ type: 'varchar', length: 16 })
  schemaVersion!: string

  @ApiProperty({ description: 'Канонический датасет объекта (схема doc-render)' })
  @Type(() => Object)
  @Column({ type: 'jsonb' })
  data!: Record<string, unknown>

  @ApiProperty({ description: 'Происхождение значений: путь → {method, assetId, extractionId, confidence, quote}' })
  @Type(() => Object)
  @Column({ type: 'jsonb' })
  provenance!: Provenance

  @ApiProperty({ required: false, nullable: true, description: 'Версия, из которой собрана эта' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Column({ type: 'int', nullable: true })
  basedOnVersion!: number | null

  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'Инженер из mock-auth (x-user-id)' })
  @IsOptional()
  @IsString()
  @Column({ type: 'uuid', nullable: true })
  createdBy!: string | null
}
