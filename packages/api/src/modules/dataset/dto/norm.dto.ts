import { ApiProperty } from '@nestjs/swagger'

/** Позиция справочника НД doc-render (NORM_REGISTRY): обозначение и полное наименование. */
export class NormDto {
  @ApiProperty({ example: 'gost_31937' })
  key!: string

  @ApiProperty({ example: 'ГОСТ 31937-2024' })
  designation!: string

  @ApiProperty({ required: false, nullable: true, example: 'Здания и сооружения. Правила обследования и мониторинга технического состояния' })
  title!: string | null
}
