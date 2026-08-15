import { ApiProperty } from '@nestjs/swagger'
import { IsOptional, IsString, Length, Matches } from 'class-validator'

const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/

export class PublishTemplateVersionDto {
  @ApiProperty({ example: '0.1.0', description: 'semver; уже опубликованная версия не переписывается' })
  @IsString()
  @Matches(SEMVER, { message: 'version must be a semver string, e.g. 0.1.0' })
  @Length(1, 32)
  version!: string

  @ApiProperty({ required: false, description: 'JSON-схема контекста шаблона (строка с JSON)' })
  @IsOptional()
  @IsString()
  contextSchema?: string

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  changelog?: string
}
