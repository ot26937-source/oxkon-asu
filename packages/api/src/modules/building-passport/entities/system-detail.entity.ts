import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsNotEmpty, IsString, Length } from 'class-validator'
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { EngineeringSystemEntity } from './engineering-system.entity'

@Entity({ name: 'system_details' })
@Index(['engineeringSystemId', 'parameterName'], { unique: true })
export class SystemDetailEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  engineeringSystemId!: string

  @ApiProperty({ example: 'material_network', maxLength: 80 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 80)
  @Column({ type: 'varchar', length: 80 })
  parameterName!: string

  @ApiProperty({ example: { material: 'Сталь оцинкованная', diameterMm: 20 } })
  @Type(() => Object)
  @Column({ type: 'jsonb' })
  parameterValue!: Record<string, unknown> | string | number | boolean | null

  @ManyToOne(() => EngineeringSystemEntity, (system: EngineeringSystemEntity) => system.details, {
    onDelete: 'CASCADE'
  })
  @JoinColumn({ name: 'engineeringSystemId' })
  engineeringSystem!: EngineeringSystemEntity
}
