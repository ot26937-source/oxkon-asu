import { ApiProperty } from '@nestjs/swagger'
import { IsString, Length } from 'class-validator'

export class CreateManagementCompanyDto {
  @ApiProperty({ example: 'УК Пента', maxLength: 180 })
  @IsString()
  @Length(2, 180)
  name!: string
}

