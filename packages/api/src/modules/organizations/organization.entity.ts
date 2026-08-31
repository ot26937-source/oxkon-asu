import { ApiProperty } from '@nestjs/swagger'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../building-passport/entities/base-uuid-v7.entity'

@Entity({ name: 'organizations' })
@Index(['nameFull'], { unique: true })
export class OrganizationEntity extends BaseUuidV7Entity {
  @ApiProperty({ example: 'ООО «Стройэксперт»', maxLength: 255 })
  @Column({ type: 'varchar', length: 255 })
  nameFull!: string

  @ApiProperty({ example: 'Стройэксперт', required: false, maxLength: 120 })
  @Column({ type: 'varchar', length: 120, nullable: true })
  shortName!: string | null

  @ApiProperty({ example: '7701234567', required: false, maxLength: 12 })
  @Column({ type: 'varchar', length: 12, nullable: true })
  inn!: string | null

  @ApiProperty({ example: '1027700000000', required: false, maxLength: 13 })
  @Column({ type: 'varchar', length: 13, nullable: true })
  ogrn!: string | null

  @ApiProperty({ example: '770101001', required: false, maxLength: 9 })
  @Column({ type: 'varchar', length: 9, nullable: true })
  kpp!: string | null

  @ApiProperty({ example: 'г. Москва, ул. Примерная, д. 1', required: false, maxLength: 512 })
  @Column({ type: 'varchar', length: 512, nullable: true })
  address!: string | null

  @ApiProperty({ example: '+7 495 000-00-00', required: false, maxLength: 32 })
  @Column({ type: 'varchar', length: 32, nullable: true })
  phone!: string | null

  @ApiProperty({ example: 'info@example.com', required: false, maxLength: 320 })
  @Column({ type: 'varchar', length: 320, nullable: true })
  email!: string | null

  @ApiProperty({ example: 'СРО-С-031.1-2019', required: false, maxLength: 64 })
  @Column({ type: 'varchar', length: 64, nullable: true })
  sroCertNumber!: string | null

  @ApiProperty({ example: '2019-05-01', required: false, format: 'date' })
  @Column({ type: 'date', nullable: true })
  sroCertDate!: string | null
}
