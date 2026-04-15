import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmptyObject, IsObject, IsOptional, IsString, IsUUID, Length } from 'class-validator'

export class CreateStructureDetailDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'UUID v7 конструктивного элемента' })
  @IsOptional()
  @IsUUID('7')
  structuralElementId?: string

  @ApiProperty({ example: 'roof_form', maxLength: 80 })
  @IsString()
  @Length(2, 80)
  parameterName!: string

  @ApiProperty({ example: { form: 'Двускатная', cover: 'Рулонная' } })
  @IsObject()
  @IsNotEmptyObject()
  parameterValue!: Record<string, unknown>
}
