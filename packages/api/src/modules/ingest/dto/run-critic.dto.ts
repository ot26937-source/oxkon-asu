import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsInt, IsOptional, Min } from 'class-validator'

export class RunCriticDto {
  @ApiProperty({ required: false, example: 2, description: 'Если не задано — последняя версия датасета' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number
}
