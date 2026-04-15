import { ApiProperty } from '@nestjs/swagger'
import { IsNumber, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'

import { CreateStructureDetailDto } from './create-structure-detail.dto'

export class CreateStructuralElementDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 дома (опционально при вложенном создании)' })
  @IsOptional()
  @IsUUID('7')
  buildingId?: string

  @ApiProperty({ format: 'uuid', description: 'UUID v7 типа конструктивного элемента' })
  @IsUUID('7')
  typeId!: string

  @ApiProperty({ required: false, example: 'Ленточный', maxLength: 120, description: 'Если не задано — берётся из типа' })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  elementType?: string

  @ApiProperty({ required: false, example: 'Железобетонные панели', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  material?: string

  @ApiProperty({ required: false, example: 'Плиточный', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  description?: string

  @ApiProperty({ example: 42 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  wearPercent!: number

  @ApiProperty({ required: false, type: () => [CreateStructureDetailDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateStructureDetailDto)
  details?: CreateStructureDetailDto[]
}
