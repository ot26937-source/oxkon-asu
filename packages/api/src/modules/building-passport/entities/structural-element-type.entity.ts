import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmpty, IsString, Length } from 'class-validator'
import { Column, Entity, Index, OneToMany } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { StructuralElementEntity } from './structural-element.entity'

@Entity({ name: 'structural_element_types' })
@Index(['name'], { unique: true })
export class StructuralElementTypeEntity extends BaseUuidV7Entity {
  @ApiProperty({ example: 'Фундамент', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 120)
  @Column({ type: 'varchar', length: 120 })
  name!: string

  @OneToMany(() => StructuralElementEntity, (element: StructuralElementEntity) => element.type)
  elements!: StructuralElementEntity[]
}

