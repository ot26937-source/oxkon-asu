import { ApiProperty } from '@nestjs/swagger'
import { IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'

import { CreateSystemDetailDto } from './create-system-detail.dto'

export class CreateEngineeringSystemDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 дома (опционально при вложенном создании)' })
  @IsOptional()
  @IsUUID('7')
  buildingId?: string

  @ApiProperty({ format: 'uuid', description: 'UUID v7 типа инженерной системы' })
  @IsUUID('7')
  typeId!: string

  @ApiProperty({ example: 'Центральная', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  systemType!: string

  @ApiProperty({ required: false, example: 'Сталь оцинкованная', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  material?: string

  @ApiProperty({ required: false, example: 'Вспененный полиэтилен', maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  insulationMaterial?: string

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(0)
  @Max(1000)
  inputsCount!: number

  @ApiProperty({ example: 54 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  wearPercent!: number

  @ApiProperty({ required: false, type: () => [CreateSystemDetailDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateSystemDetailDto)
  details?: CreateSystemDetailDto[]
}
