import { ApiProperty } from '@nestjs/swagger'
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested
} from 'class-validator'
import { Type } from 'class-transformer'

import { CreateAddressDto } from './create-address.dto'
import { UpsertAreaDto } from './upsert-area.dto'
import { CreateEngineeringSystemDto } from './create-engineering-system.dto'
import { CreateStructuralElementDto } from './create-structural-element.dto'

export class CreateBuildingDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 адреса (если адрес уже существует)' })
  @IsOptional()
  @IsUUID('7')
  addressId?: string

  @ApiProperty({ required: false, type: () => CreateAddressDto, description: 'Новый адрес для создания' })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateAddressDto)
  address?: CreateAddressDto

  @ApiProperty({ required: false, type: () => UpsertAreaDto, description: 'Данные по площади' })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpsertAreaDto)
  area?: UpsertAreaDto

  @ApiProperty({ required: false, type: () => [CreateEngineeringSystemDto], description: 'Инженерные системы' })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateEngineeringSystemDto)
  systems?: CreateEngineeringSystemDto[]

  @ApiProperty({ required: false, type: () => [CreateStructuralElementDto], description: 'Конструктивные элементы' })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CreateStructuralElementDto)
  elements?: CreateStructuralElementDto[]

  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 управляющей компании' })
  @IsOptional()
  @IsUUID('7')
  managementCompanyId?: string

  @ApiProperty({ example: '50:15:0000000:79277', maxLength: 40 })
  @IsString()
  @Length(8, 40)
  cadastralNumber!: string

  @ApiProperty({ example: 1963 })
  @IsInt()
  @Min(1800)
  @Max(2200)
  yearBuilt!: number

  @ApiProperty({ example: 1963 })
  @IsInt()
  @Min(1800)
  @Max(2200)
  yearCommissioned!: number

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  floors!: number

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(0)
  undergroundFloors!: number

  @ApiProperty({ example: 'Многоквартирный дом', maxLength: 120 })
  @IsString()
  @Length(2, 120)
  buildingType!: string

  @ApiProperty({ example: '121', maxLength: 64 })
  @IsString()
  @Length(1, 64)
  series!: string

  @ApiProperty({ example: false })
  @IsBoolean()
  isEmergency!: boolean

  @ApiProperty({ example: 'Исправный', maxLength: 80 })
  @IsString()
  @Length(2, 80)
  conditionState!: string

  @ApiProperty({ example: 48 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  wearPercent!: number

  @ApiProperty({ example: '2023-04-06', format: 'date' })
  @IsDateString()
  wearDate!: string

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(0)
  entrances!: number

  @ApiProperty({ example: 80 })
  @IsInt()
  @Min(0)
  apartments!: number

  @ApiProperty({ example: 64 })
  @IsInt()
  @Min(0)
  balconies!: number

  @ApiProperty({ example: false })
  @IsBoolean()
  accessibleEnvironment!: boolean

  @ApiProperty({ example: false })
  @IsBoolean()
  culturalHeritage!: boolean

  @ApiProperty({ required: false, maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  notes?: string
}
