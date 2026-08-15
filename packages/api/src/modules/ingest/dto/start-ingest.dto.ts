import { ApiProperty } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { ArrayNotEmpty, IsArray, IsBoolean, IsOptional, IsUUID } from 'class-validator'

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

  @ApiProperty({
    required: false,
    default: false,
    description: 'Прогнать конвейер заново, включая уже завершённые стадии (повторные вызовы LLM платные)'
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  force?: boolean
}
