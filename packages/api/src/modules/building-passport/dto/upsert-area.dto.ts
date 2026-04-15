import { ApiProperty } from '@nestjs/swagger'
import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator'

export class UpsertAreaDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 дома' })
  @IsOptional()
  @IsUUID('7')
  buildingId?: string

  @ApiProperty({ example: 3527.3 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  totalArea!: number

  @ApiProperty({ example: 3544.2 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  residentialArea!: number

  @ApiProperty({ example: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  nonResidentialArea!: number

  @ApiProperty({ example: 399.2 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  commonArea!: number

  @ApiProperty({ example: 21001 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  landArea!: number
}
