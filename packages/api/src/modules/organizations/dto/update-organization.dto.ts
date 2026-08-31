import { ApiProperty } from '@nestjs/swagger'
import { IsDateString, IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator'

export class UpdateOrganizationDto {
  @ApiProperty({ example: 'ООО «Стройэксперт»', required: false, maxLength: 255 })
  @IsOptional()
  @IsString()
  @Length(2, 255)
  nameFull?: string

  @ApiProperty({ example: 'Стройэксперт', required: false, maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(2, 120)
  shortName?: string

  @ApiProperty({ example: '7701234567', required: false, maxLength: 12 })
  @IsOptional()
  @Matches(/^\d{10}(\d{2})?$/)
  inn?: string

  @ApiProperty({ example: '1027700000000', required: false, maxLength: 13 })
  @IsOptional()
  @Matches(/^\d{10}(\d{3})?$/)
  ogrn?: string

  @ApiProperty({ example: '770101001', required: false, maxLength: 9 })
  @IsOptional()
  @Matches(/^\d{9}$/)
  kpp?: string

  @ApiProperty({ example: 'г. Москва, ул. Примерная, д. 1', required: false, maxLength: 512 })
  @IsOptional()
  @IsString()
  @Length(2, 512)
  address?: string

  @ApiProperty({ example: '+7 495 000-00-00', required: false, maxLength: 32 })
  @IsOptional()
  @IsString()
  @Length(5, 32)
  phone?: string

  @ApiProperty({ example: 'info@example.com', required: false, maxLength: 320 })
  @IsOptional()
  @IsEmail()
  email?: string

  @ApiProperty({ example: 'СРО-С-031.1-2019', required: false, maxLength: 64 })
  @IsOptional()
  @IsString()
  @Length(2, 64)
  sroCertNumber?: string

  @ApiProperty({ example: '2019-05-01', required: false, format: 'date' })
  @IsOptional()
  @IsDateString()
  sroCertDate?: string
}
