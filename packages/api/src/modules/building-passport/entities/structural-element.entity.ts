import { ApiProperty } from '@nestjs/swagger'
import { IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator'
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { BuildingEntity } from './building.entity'
import { numericTransformer } from './numeric.transformer'
import { StructuralElementTypeEntity } from './structural-element-type.entity'
import { StructureDetailEntity } from './structure-detail.entity'

@Entity({ name: 'structural_elements' })
@Index(['buildingId', 'typeId'], { unique: true })
@Check(`"wearPercent" >= 0 AND "wearPercent" <= 100`)
export class StructuralElementEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  typeId!: string

  @ApiProperty({ example: 'Ленточный', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  @Column({ type: 'varchar', length: 120 })
  elementType!: string

  @ApiProperty({ example: 'Сборный железобетон', maxLength: 160, required: false })
  @IsOptional()
  @IsString()
  @Length(1, 160)
  @Column({ type: 'varchar', length: 160, nullable: true })
  material!: string | null

  @ApiProperty({ example: 'Описание конструкции', maxLength: 500, required: false })
  @IsOptional()
  @IsString()
  @Length(1, 500)
  @Column({ type: 'varchar', length: 500, nullable: true })
  description!: string | null

  @ApiProperty({ example: 42 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  @Column({ type: 'numeric', precision: 5, scale: 2, transformer: numericTransformer })
  wearPercent!: number

  @ManyToOne(() => BuildingEntity, (building: BuildingEntity) => building.structuralElements, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'buildingId' })
  building!: BuildingEntity

  @ManyToOne(() => StructuralElementTypeEntity, (type: StructuralElementTypeEntity) => type.elements, {
    onDelete: 'RESTRICT'
  })
  @JoinColumn({ name: 'typeId' })
  type!: StructuralElementTypeEntity

  @OneToMany(() => StructureDetailEntity, (detail: StructureDetailEntity) => detail.structuralElement)
  details!: StructureDetailEntity[]
}
