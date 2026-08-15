import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsInt, Min } from 'class-validator'

export class ApproveDatasetDto {
  @ApiProperty({ example: 2, description: 'Версия, которую утверждают' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number
}
