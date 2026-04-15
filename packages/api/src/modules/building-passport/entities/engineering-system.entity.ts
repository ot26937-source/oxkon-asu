import { ApiProperty } from '@nestjs/swagger'
import { IsInt, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { BuildingEntity } from './building.entity'
import { EngineeringSystemTypeEntity } from './engineering-system-type.entity'
import { numericTransformer } from './numeric.transformer'
import { SystemDetailEntity } from './system-detail.entity'

@Entity({ name: 'engineering_systems' })
@Index(['buildingId', 'typeId'], { unique: true })
@Check(`"inputsCount" >= 0`)
@Check(`"wearPercent" >= 0 AND "wearPercent" <= 100`)
export class EngineeringSystemEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  typeId!: string

  @ApiProperty({ example: 'Центральная', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  @Column({ type: 'varchar', length: 120 })
  systemType!: string

  @ApiProperty({ example: 'Сталь оцинкованная', maxLength: 120, required: false })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Column({ type: 'varchar', length: 120, nullable: true })
  material!: string | null

  @ApiProperty({ example: 'Вспененный полиэтилен', maxLength: 120, required: false })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Column({ type: 'varchar', length: 120, nullable: true })
  insulationMaterial!: string | null

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(0)
  @Max(1000)
  @Column({ type: 'int', default: 0 })
  inputsCount!: number

  @ApiProperty({ example: 54 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  @Column({ type: 'numeric', precision: 5, scale: 2, transformer: numericTransformer })
  wearPercent!: number

  @ManyToOne(() => BuildingEntity, (building: BuildingEntity) => building.engineeringSystems, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'buildingId' })
  building!: BuildingEntity

  @ManyToOne(() => EngineeringSystemTypeEntity, (type: EngineeringSystemTypeEntity) => type.systems, {
    onDelete: 'RESTRICT'
  })
  @JoinColumn({ name: 'typeId' })
  type!: EngineeringSystemTypeEntity

  @OneToMany(() => SystemDetailEntity, (detail: SystemDetailEntity) => detail.engineeringSystem, { cascade: false })
  details!: SystemDetailEntity[]
}
