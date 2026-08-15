import { ApiProperty } from '@nestjs/swagger'

/** Ответ doc-render POST /validate — отдаётся наружу как есть, без переинтерпретации. */
export class ValidationReportDto {
  @ApiProperty()
  ok!: boolean

  @ApiProperty({ type: [String], description: 'Пути обязательных полей, которых нет в датасете' })
  missing!: string[]

  @ApiProperty({ type: [String] })
  errors!: string[]
}
