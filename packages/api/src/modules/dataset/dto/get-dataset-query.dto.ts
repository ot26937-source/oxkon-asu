import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsInt, IsOptional, Min } from 'class-validator'

export class GetDatasetQueryDto {
  @ApiProperty({ required: false, example: 1, description: 'Если не задано — последняя версия' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number
}
