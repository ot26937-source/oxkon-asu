import { ApiProperty } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsOptional, IsString } from 'class-validator'

export class ImportAssetsDto {
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Относительные пути файлов в том же порядке, что и files[]; иначе берётся originalname'
  })
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsString({ each: true })
  paths?: string[]
}
