import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmpty, IsString, Length } from 'class-validator'
import { Column, Entity, Index, OneToMany } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { EngineeringSystemEntity } from './engineering-system.entity'

@Entity({ name: 'engineering_system_types' })
@Index(['name'], { unique: true })
export class EngineeringSystemTypeEntity extends BaseUuidV7Entity {
  @ApiProperty({ example: 'Теплоснабжение', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 120)
  @Column({ type: 'varchar', length: 120 })
  name!: string

  @OneToMany(() => EngineeringSystemEntity, (system: EngineeringSystemEntity) => system.type)
  systems!: EngineeringSystemEntity[]
}

