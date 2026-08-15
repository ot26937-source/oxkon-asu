import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsOptional, IsString, Length } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'

export const TEMPLATE_VERSION_STATUSES = ['active', 'deprecated'] as const

export type TemplateVersionStatus = (typeof TEMPLATE_VERSION_STATUSES)[number]

/**
 * Версия шаблона — неизменяемый бандл в MinIO (.docx или .zip с main.docx).
 * Перевыпуск = новая версия: документ, сгенерированный по версии, обязан
 * воспроизводиться, поэтому s3Bundle уже созданной версии не переписывается.
 */
@Entity({ name: 'template_versions' })
@Index(['templateId', 'version'], { unique: true })
export class TemplateVersionEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  templateId!: string

  @ApiProperty({ example: '0.1.0', maxLength: 32 })
  @IsString()
  @Length(1, 32)
  @Column({ type: 'varchar', length: 32 })
  version!: string

  @ApiProperty({ enum: TEMPLATE_VERSION_STATUSES, example: 'active' })
  @IsIn(TEMPLATE_VERSION_STATUSES)
  @Column({ type: 'varchar', length: 16, default: 'active' })
  status!: TemplateVersionStatus

  @ApiProperty({ example: 'templates/tzk/0.1.0/main.docx', maxLength: 512 })
  @IsString()
  @Length(1, 512)
  @Column({ type: 'varchar', length: 512 })
  s3Bundle!: string

  @ApiProperty({ required: false, nullable: true, description: 'JSON-схема контекста шаблона' })
  @IsOptional()
  @Type(() => Object)
  @Column({ type: 'jsonb', nullable: true })
  contextSchema!: Record<string, unknown> | null

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @Column({ type: 'text', nullable: true })
  changelog!: string | null
}
