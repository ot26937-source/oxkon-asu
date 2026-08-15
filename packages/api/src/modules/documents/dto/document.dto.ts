import { ApiProperty } from '@nestjs/swagger'

import { ARTIFACT_TYPES } from '../entities/document-artifact.entity'
import type { ArtifactType } from '../entities/document-artifact.entity'
import { DOCUMENT_JOB_STATUSES, DOCUMENT_MODES } from '../entities/document-job.entity'
import type { DocumentJobStatus, DocumentMode } from '../entities/document-job.entity'

export class DocumentArtifactDto {
  @ApiProperty({ enum: ARTIFACT_TYPES })
  type!: ArtifactType

  @ApiProperty({ description: 'Presigned URL на файл в MinIO' })
  presignedUrl!: string

  @ApiProperty()
  sha256!: string

  @ApiProperty({ example: 1579766 })
  bytes!: number
}

export class DocumentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'uuid' })
  buildingId!: string

  @ApiProperty({ enum: DOCUMENT_JOB_STATUSES })
  status!: DocumentJobStatus

  @ApiProperty({ enum: DOCUMENT_MODES })
  mode!: DocumentMode

  @ApiProperty({ required: false, nullable: true, example: '0.1.0', description: 'null — шаблон из образа doc-render' })
  templateVersion!: string | null

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    description: 'sha256 фактически использованного шаблона; null — рендер ещё не выполнен'
  })
  templateSha256!: string | null

  @ApiProperty({ example: 2 })
  datasetVersion!: number

  @ApiProperty({ type: [DocumentArtifactDto] })
  artifacts!: DocumentArtifactDto[]

  @ApiProperty({ required: false, nullable: true })
  error!: string | null

  @ApiProperty({ required: false, nullable: true, type: [String] })
  warnings!: string[] | null

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date
}

export class DocumentJobCreatedDto {
  @ApiProperty({ format: 'uuid' })
  documentJobId!: string

  @ApiProperty({ enum: DOCUMENT_JOB_STATUSES, description: 'Существующее задание отдаётся со своим статусом' })
  status!: DocumentJobStatus
}
