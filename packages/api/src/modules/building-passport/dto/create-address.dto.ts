import { ApiProperty } from '@nestjs/swagger'
import { IsOptional, IsString, Length, Matches } from 'class-validator'

export class CreateAddressDto {
  @ApiProperty({ example: 'Московская область', maxLength: 120 })
  @IsString()
  @Length(2, 120)
  region!: string

  @ApiProperty({ example: 'Балашиха', maxLength: 120 })
  @IsString()
  @Length(2, 120)
  city!: string

  @ApiProperty({ example: 'мкр. 1 Мая', maxLength: 160 })
  @IsString()
  @Length(1, 160)
  street!: string

  @ApiProperty({ example: '1', maxLength: 40 })
  @IsString()
  @Length(1, 40)
  house!: string

  @ApiProperty({ example: '46704000001', maxLength: 11 })
  @IsString()
  @Matches(/^\d{11}$/)
  oktmo!: string

  @ApiProperty({ required: false, example: '143900', maxLength: 12 })
  @IsOptional()
  @IsString()
  @Length(3, 12)
  postalCode?: string
}

