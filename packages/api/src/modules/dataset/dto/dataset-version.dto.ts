import { ApiProperty } from '@nestjs/swagger'

import { DATASET_STATUSES } from '../entities/object-dataset.entity'
import type { DatasetStatus } from '../entities/object-dataset.entity'

/** Строка истории версий: сами данные в списке не отдаются — они большие. */
export class DatasetVersionDto {
  @ApiProperty({ example: 1 })
  version!: number

  @ApiProperty({ enum: DATASET_STATUSES })
  status!: DatasetStatus

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdBy!: string | null

  @ApiProperty({ required: false, nullable: true })
  basedOnVersion!: number | null
}
