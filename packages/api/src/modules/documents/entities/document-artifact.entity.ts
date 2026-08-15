import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsInt, IsString, Length, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'
import { numericTransformer } from '../../building-passport/entities/numeric.transformer'

export const ARTIFACT_TYPES = ['docx', 'pdf'] as const

export type ArtifactType = (typeof ARTIFACT_TYPES)[number]

/** Файл, собранный doc-render. Уникальность (jobId, type) — повтор задания не плодит строки. */
@Entity({ name: 'document_artifacts' })
@Index(['jobId', 'type'], { unique: true })
export class DocumentArtifactEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  jobId!: string

  @ApiProperty({ enum: ARTIFACT_TYPES, example: 'docx' })
  @IsIn(ARTIFACT_TYPES)
  @Column({ type: 'varchar', length: 8 })
  type!: ArtifactType

  @ApiProperty({ example: 'artifacts/doc.1f0c…/tzk.docx', maxLength: 512 })
  @IsString()
  @Length(1, 512)
  @Column({ type: 'varchar', length: 512 })
  s3Key!: string

  @ApiProperty({ maxLength: 64 })
  @IsString()
  @Length(64, 64)
  @Column({ type: 'varchar', length: 64 })
  sha256!: string

  @ApiProperty({ example: 1579766 })
  @IsInt()
  @Min(0)
  @Column({ type: 'bigint', transformer: numericTransformer })
  bytes!: number
}
