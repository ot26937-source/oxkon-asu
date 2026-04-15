import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsNotEmpty, IsString, Length } from 'class-validator'
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { StructuralElementEntity } from './structural-element.entity'

@Entity({ name: 'structure_details' })
@Index(['structuralElementId', 'parameterName'], { unique: true })
export class StructureDetailEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  structuralElementId!: string

  @ApiProperty({ example: 'roof_form', maxLength: 80 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 80)
  @Column({ type: 'varchar', length: 80 })
  parameterName!: string

  @ApiProperty({ example: { form: 'Двускатная', cover: 'Рулонная' } })
  @Type(() => Object)
  @Column({ type: 'jsonb' })
  parameterValue!: Record<string, unknown> | string | number | boolean | null

  @ManyToOne(() => StructuralElementEntity, (element: StructuralElementEntity) => element.details, {
    onDelete: 'CASCADE'
  })
  @JoinColumn({ name: 'structuralElementId' })
  structuralElement!: StructuralElementEntity
}
