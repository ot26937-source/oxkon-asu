import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmpty, IsOptional, IsString, Length, Matches } from 'class-validator'
import { Column, Entity, Index, OneToMany } from 'typeorm'

import { BuildingEntity } from './building.entity'
import { BaseUuidV7Entity } from './base-uuid-v7.entity'

@Entity({ name: 'addresses' })
@Index(['region', 'city', 'street', 'house'], { unique: true })
export class AddressEntity extends BaseUuidV7Entity {
  @ApiProperty({ example: 'Московская область', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 120)
  @Column({ type: 'varchar', length: 120 })
  region!: string

  @ApiProperty({ example: 'Балашиха', maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 120)
  @Column({ type: 'varchar', length: 120 })
  city!: string

  @ApiProperty({ example: 'мкр. 1 Мая', maxLength: 160 })
  @IsString()
  @IsNotEmpty()
  @Length(1, 160)
  @Column({ type: 'varchar', length: 160 })
  street!: string

  @ApiProperty({ example: '1', maxLength: 40 })
  @IsString()
  @IsNotEmpty()
  @Length(1, 40)
  @Column({ type: 'varchar', length: 40 })
  house!: string

  @ApiProperty({ example: '46704000001', maxLength: 11 })
  @IsString()
  @Matches(/^\d{11}$/)
  @Column({ type: 'varchar', length: 11 })
  oktmo!: string

  @ApiProperty({ example: '143900', required: false, maxLength: 12 })
  @IsOptional()
  @IsString()
  @Length(3, 12)
  @Column({ type: 'varchar', length: 12, nullable: true })
  postalCode!: string | null

  @OneToMany(() => BuildingEntity, (building: BuildingEntity) => building.address)
  buildings!: BuildingEntity[]
}
