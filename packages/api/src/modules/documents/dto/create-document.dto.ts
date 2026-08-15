import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Min } from 'class-validator'

import { DOCUMENT_MODES } from '../entities/document-job.entity'
import type { DocumentMode } from '../entities/document-job.entity'

export class CreateDocumentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('7')
  buildingId!: string

  @ApiProperty({ example: 'tzk', maxLength: 64 })
  @IsString()
  @Length(1, 64)
  templateKey!: string

  @ApiProperty({
    required: false,
    example: '0.1.0',
    description: 'Если не задано — последняя активная версия шаблона, а при пустом реестре шаблон из образа doc-render'
  })
  @IsOptional()
  @IsString()
  @Length(1, 32)
  templateVersion?: string

  @ApiProperty({ required: false, example: 2, description: 'Если не задано — последняя версия датасета' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  datasetVersion?: number

  @ApiProperty({ enum: DOCUMENT_MODES, example: 'final', description: 'final требует утверждённого датасета' })
  @IsIn(DOCUMENT_MODES)
  mode!: DocumentMode

  @ApiProperty({ required: false, description: 'Опции рендера doc-render; входят в renderKey' })
  @IsOptional()
  @IsObject()
  options?: Record<string, unknown>
}
