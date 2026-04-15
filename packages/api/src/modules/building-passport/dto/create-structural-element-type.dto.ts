import { ApiProperty } from '@nestjs/swagger'
import { IsString, Length } from 'class-validator'

export class CreateStructuralElementTypeDto {
  @ApiProperty({ example: 'Фундамент', maxLength: 120 })
  @IsString()
  @Length(2, 120)
  name!: string
}

