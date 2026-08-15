import { ApiProperty } from '@nestjs/swagger'
import { IsUUID } from 'class-validator'

export class ListDocumentsQueryDto {
  @ApiProperty({ format: 'uuid', description: 'История генераций объекта' })
  @IsUUID('7')
  buildingId!: string
}
