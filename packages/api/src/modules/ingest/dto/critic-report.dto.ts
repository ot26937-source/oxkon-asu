import { ApiProperty } from '@nestjs/swagger'

import { CRITIC_SEVERITIES } from '../schemas/llm-output.schemas'
import type { CriticFinding } from '../schemas/llm-output.schemas'

export class CriticFindingDto {
  @ApiProperty({ example: 'constructions[2].category', description: 'Путь значения в датасете' })
  path!: string

  @ApiProperty({ example: 'Категория противоречит описанным дефектам.' })
  issue!: string

  @ApiProperty({ enum: CRITIC_SEVERITIES, example: 'error' })
  severity!: CriticFinding['severity']

  @ApiProperty({ required: false, nullable: true })
  suggestion?: string | null
}

export class CriticReportDto {
  @ApiProperty({ example: 3, description: 'Проверенная версия датасета' })
  version!: number

  @ApiProperty({ example: '1.0.0' })
  promptVersion!: string

  @ApiProperty({ type: [CriticFindingDto] })
  findings!: CriticFinding[]

  @ApiProperty({ example: 2, description: 'Сколько извлечений получили замечания (остальные — без адресата)' })
  attached!: number
}
