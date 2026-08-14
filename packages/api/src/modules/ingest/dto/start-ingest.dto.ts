import { ApiProperty } from '@nestjs/swagger'
import { ArrayNotEmpty, IsArray, IsOptional, IsUUID } from 'class-validator'

export class StartIngestDto {
  @ApiProperty({
    required: false,
    type: [String],
    format: 'uuid',
    description: 'Если не задано — берутся все изображения объекта'
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('7', { each: true })
  assetIds?: string[]
}
