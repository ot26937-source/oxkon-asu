import { ApiProperty } from '@nestjs/swagger'

import { INGEST_STAGES } from '../ingest.constants'
import type { IngestStage } from '../ingest.constants'

export class StageSummaryDto {
  @ApiProperty({ enum: INGEST_STAGES })
  stage!: IngestStage

  @ApiProperty()
  queued!: number

  @ApiProperty()
  running!: number

  @ApiProperty()
  completed!: number

  @ApiProperty()
  failed!: number
}

export class IngestSummaryDto {
  @ApiProperty({ description: 'Изображений объекта, пригодных для конвейера' })
  assets!: number

  @ApiProperty({ type: [StageSummaryDto] })
  stages!: StageSummaryDto[]
}
