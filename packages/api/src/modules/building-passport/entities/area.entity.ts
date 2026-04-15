import { ApiProperty } from '@nestjs/swagger'
import { IsNumber, IsString, Max, Min } from 'class-validator'
import { Check, Column, Entity, JoinColumn, OneToOne } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { BuildingEntity } from './building.entity'
import { numericTransformer } from './numeric.transformer'

@Entity({ name: 'areas' })
@Check(`"totalArea" >= 0`)
@Check(`"residentialArea" >= 0`)
@Check(`"nonResidentialArea" >= 0`)
@Check(`"commonArea" >= 0`)
@Check(`"landArea" >= 0`)
export class AreaEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid', unique: true })
  buildingId!: string

  @ApiProperty({ example: 3527.3 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  totalArea!: number

  @ApiProperty({ example: 3544.2 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  @Column({ type: 'numeric', precision: 14, scale: 2, transformer: numericTransformer })
  residentialArea!: number

  @ApiProperty({ example: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  nonResidentialArea!: number

  @ApiProperty({ example: 399.2 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  commonArea!: number

  @ApiProperty({ example: 21001 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000000)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, transformer: numericTransformer })
  landArea!: number

  @OneToOne(() => BuildingEntity, (building: BuildingEntity) => building.area, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'buildingId' })
  building!: BuildingEntity
}
