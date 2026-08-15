import { ApiProperty } from '@nestjs/swagger'

import { SECTION_FIELDS } from '../drafting.constants'
import type { SectionField } from '../drafting.constants'

export const DRAFT_STATUSES = ['drafted', 'refused', 'reviewed', 'stale'] as const

export type DraftStatus = (typeof DRAFT_STATUSES)[number]

export class DraftItemDto {
  @ApiProperty({ example: 'foundations', description: 'Ключ конструкции датасета' })
  key!: string

  @ApiProperty({ enum: SECTION_FIELDS, example: 'description' })
  field!: SectionField

  @ApiProperty({
    enum: DRAFT_STATUSES,
    example: 'drafted',
    description:
      'drafted — черновик на ревью; refused — писать не из чего; reviewed — запись уже проверена человеком; ' +
      'stale — проверенный черновик написан по изменившимся данным и возвращён на пересмотр'
  })
  status!: DraftStatus

  @ApiProperty({ required: false, format: 'uuid', description: 'Запись extraction_results с черновиком' })
  extractionId?: string

  @ApiProperty({ required: false, description: 'Причина отказа или описание расхождения данных (status=stale)' })
  reason?: string

  @ApiProperty({
    required: false,
    isArray: true,
    description: 'Ссылки на нормативные документы вне справочника (severity=error блокирует accept)'
  })
  issues?: string[]

  @ApiProperty({
    required: false,
    isArray: true,
    description: 'Дефекты, работы по которым в рекомендации не названы (severity=warn)'
  })
  uncovered?: string[]
}

export class DraftReportDto {
  @ApiProperty({ example: 3, description: 'Версия датасета, по которой писались черновики' })
  version!: number

  @ApiProperty({ example: '1.0.0' })
  promptVersion!: string

  @ApiProperty({ type: [DraftItemDto] })
  items!: DraftItemDto[]
}
