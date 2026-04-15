import { ApiProperty } from '@nestjs/swagger'
import { IsString, Length } from 'class-validator'

export class CreateEngineeringSystemTypeDto {
  @ApiProperty({ example: 'Теплоснабжение', maxLength: 120 })
  @IsString()
  @Length(2, 120)
  name!: string
}

