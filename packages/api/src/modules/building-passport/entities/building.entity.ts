import { ApiProperty } from '@nestjs/swagger'
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min
} from 'class-validator'
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, OneToOne } from 'typeorm'

import { AddressEntity } from './address.entity'
import { AreaEntity } from './area.entity'
import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { EngineeringSystemEntity } from './engineering-system.entity'
import { ManagementHistoryEntity } from './management-history.entity'
import { StructuralElementEntity } from './structural-element.entity'
import { numericTransformer } from './numeric.transformer'

@Entity({ name: 'buildings' })
@Index(['cadastralNumber'], { unique: true })
@Check(`"yearBuilt" >= 1800`)
@Check(`"yearBuilt" <= 2200`)
@Check(`"yearCommissioned" >= 1800`)
@Check(`"yearCommissioned" <= 2200`)
@Check(`"floors" > 0`)
@Check(`"undergroundFloors" >= 0`)
@Check(`"entrances" >= 0`)
@Check(`"apartments" >= 0`)
@Check(`"balconies" >= 0`)
@Check(`"wearPercent" >= 0 AND "wearPercent" <= 100`)
@Check(`"yearCommissioned" >= "yearBuilt"`)
export class BuildingEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @IsNotEmpty()
  @Column({ type: 'uuid' })
  addressId!: string

  @ApiProperty({ example: '50:15:0000000:79277', maxLength: 40 })
  @IsString()
  @Length(8, 40)
  @Column({ type: 'varchar', length: 40 })
  cadastralNumber!: string

  @ApiProperty({ example: 1963 })
  @IsInt()
  @Min(1800)
  @Max(2200)
  @Column({ type: 'int' })
  yearBuilt!: number

  @ApiProperty({ example: 1963 })
  @IsInt()
  @Min(1800)
  @Max(2200)
  @Column({ type: 'int' })
  yearCommissioned!: number

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Column({ type: 'int' })
  floors!: number

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(0)
  @Column({ type: 'int', default: 0 })
  undergroundFloors!: number

  @ApiProperty({ example: 'Многоквартирный дом', maxLength: 120 })
  @IsString()
  @Length(2, 120)
  @Column({ type: 'varchar', length: 120 })
  buildingType!: string

  @ApiProperty({ example: '121', maxLength: 64 })
  @IsString()
  @Length(1, 64)
  @Column({ type: 'varchar', length: 64 })
  series!: string

  @ApiProperty({ example: false })
  @IsBoolean()
  @Column({ type: 'boolean', default: false })
  isEmergency!: boolean

  @ApiProperty({ example: 'Исправный', maxLength: 80 })
  @IsString()
  @Length(2, 80)
  @Column({ type: 'varchar', length: 80 })
  conditionState!: string

  @ApiProperty({ example: 48 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  @Column({ type: 'numeric', precision: 5, scale: 2, transformer: numericTransformer })
  wearPercent!: number

  @ApiProperty({ example: '2023-04-06', format: 'date' })
  @IsDateString()
  @Column({ type: 'date' })
  wearDate!: string

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(0)
  @Column({ type: 'int', default: 0 })
  entrances!: number

  @ApiProperty({ example: 80 })
  @IsInt()
  @Min(0)
  @Column({ type: 'int', default: 0 })
  apartments!: number

  @ApiProperty({ example: 64 })
  @IsInt()
  @Min(0)
  @Column({ type: 'int', default: 0 })
  balconies!: number

  @ApiProperty({ example: false })
  @IsBoolean()
  @Column({ type: 'boolean', default: false })
  accessibleEnvironment!: boolean

  @ApiProperty({ example: false })
  @IsBoolean()
  @Column({ type: 'boolean', default: false })
  culturalHeritage!: boolean

  @ApiProperty({ example: '01.01.1970', required: false, maxLength: 120 })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Column({ type: 'varchar', length: 120, nullable: true })
  notes!: string | null

  @ManyToOne(() => AddressEntity, (address: AddressEntity) => address.buildings, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'addressId' })
  address!: AddressEntity

  @OneToOne(() => AreaEntity, (area: AreaEntity) => area.building)
  area!: AreaEntity

  @OneToMany(() => ManagementHistoryEntity, (history: ManagementHistoryEntity) => history.building)
  managementHistory!: ManagementHistoryEntity[]

  @OneToMany(() => EngineeringSystemEntity, (system: EngineeringSystemEntity) => system.building)
  engineeringSystems!: EngineeringSystemEntity[]

  @OneToMany(() => StructuralElementEntity, (element: StructuralElementEntity) => element.building)
  structuralElements!: StructuralElementEntity[]
}
