import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsString, Length } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'

export const TEMPLATE_ENGINES = ['docxtpl'] as const

export type TemplateEngine = (typeof TEMPLATE_ENGINES)[number]

/** Реестр шаблонов: key — стабильное имя вида "tzk", по нему запрашивают генерацию. */
@Entity({ name: 'document_templates' })
@Index(['key'], { unique: true })
export class DocumentTemplateEntity extends BaseUuidV7Entity {
  @ApiProperty({ example: 'tzk', maxLength: 64 })
  @IsString()
  @Length(1, 64)
  @Column({ type: 'varchar', length: 64 })
  key!: string

  @ApiProperty({ example: 'Техническое заключение по обследованию', maxLength: 255 })
  @IsString()
  @Length(1, 255)
  @Column({ type: 'varchar', length: 255 })
  name!: string

  @ApiProperty({ enum: TEMPLATE_ENGINES, example: 'docxtpl' })
  @IsIn(TEMPLATE_ENGINES)
  @Column({ type: 'varchar', length: 32, default: 'docxtpl' })
  engine!: TemplateEngine
}
