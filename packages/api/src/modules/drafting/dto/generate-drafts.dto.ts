import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { ArrayNotEmpty, IsArray, IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator'

import { SECTION_FIELDS } from '../drafting.constants'
import type { SectionField } from '../drafting.constants'

export class GenerateDraftsDto {
  @ApiProperty({ required: false, example: 3, description: 'Если не задано — последняя версия датасета' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number

  @ApiProperty({
    required: false,
    example: ['foundations', 'roofing'],
    description: 'Ключи конструкций; если не заданы — все конструкции версии'
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  keys?: string[]

  @ApiProperty({ required: false, enum: SECTION_FIELDS, isArray: true, example: ['recommendation'] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsIn(SECTION_FIELDS, { each: true })
  fields?: SectionField[]
}
