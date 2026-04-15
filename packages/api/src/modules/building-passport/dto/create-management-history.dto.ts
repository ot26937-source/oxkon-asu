import { ApiProperty } from '@nestjs/swagger'
import { IsDateString, IsOptional, IsUUID } from 'class-validator'

export class CreateManagementHistoryDto {
  @ApiProperty({ format: 'uuid', description: 'UUID v7 дома' })
  @IsUUID('7')
  buildingId!: string

  @ApiProperty({ format: 'uuid', description: 'UUID v7 управляющей компании' })
  @IsUUID('7')
  companyId!: string

  @ApiProperty({ example: '1970-01-01', format: 'date' })
  @IsDateString()
  startDate!: string

  @ApiProperty({ required: false, format: 'date', nullable: true })
  @IsOptional()
  @IsDateString()
  endDate?: string
}

