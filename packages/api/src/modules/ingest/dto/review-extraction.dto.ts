import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsObject, IsOptional, IsString, Length } from 'class-validator'

export const REVIEW_ACTIONS = ['accept', 'edit', 'reject'] as const

export type ReviewAction = (typeof REVIEW_ACTIONS)[number]

export class ReviewExtractionDto {
  @ApiProperty({ enum: REVIEW_ACTIONS, example: 'edit' })
  @IsIn(REVIEW_ACTIONS)
  action!: ReviewAction

  @ApiProperty({
    required: false,
    type: Object,
    description: 'JSON merge patch поверх payload (обязателен для action=edit): null удаляет ключ'
  })
  @IsOptional()
  @IsObject()
  patch?: Record<string, unknown>

  @ApiProperty({ required: false, maxLength: 2000 })
  @IsOptional()
  @IsString()
  @Length(1, 2000)
  comment?: string
}
