import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmptyObject, IsObject, IsOptional, IsString, IsUUID, Length } from 'class-validator'

export class CreateSystemDetailDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 инженерной системы' })
  @IsOptional()
  @IsUUID('7')
  engineeringSystemId?: string

  @ApiProperty({ example: 'material_network', maxLength: 80 })
  @IsString()
  @Length(2, 80)
  parameterName!: string

  @ApiProperty({ example: { material: 'Сталь оцинкованная', diameterMm: 20 } })
  @IsObject()
  @IsNotEmptyObject()
  parameterValue!: Record<string, unknown>
}
