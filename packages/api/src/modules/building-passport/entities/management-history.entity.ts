import { ApiProperty } from '@nestjs/swagger'
import { IsDateString, IsString } from 'class-validator'
import { Check, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { BuildingEntity } from './building.entity'
import { ManagementCompanyEntity } from './management-company.entity'

@Entity({ name: 'management_history' })
@Index(['buildingId', 'startDate'], { unique: true })
@Check(`"endDate" IS NULL OR "endDate" >= "startDate"`)
export class ManagementHistoryEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ format: 'uuid' })
  @IsString()
  @Column({ type: 'uuid' })
  companyId!: string

  @ApiProperty({ example: '1970-01-01', format: 'date' })
  @IsDateString()
  @Column({ type: 'date' })
  startDate!: string

  @ApiProperty({ example: null, required: false, format: 'date', nullable: true })
  @Column({ type: 'date', nullable: true })
  endDate!: string | null

  @ManyToOne(() => BuildingEntity, (building: BuildingEntity) => building.managementHistory, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'buildingId' })
  building!: BuildingEntity

  @ManyToOne(() => ManagementCompanyEntity, (company: ManagementCompanyEntity) => company.history, {
    onDelete: 'RESTRICT'
  })
  @JoinColumn({ name: 'companyId' })
  company!: ManagementCompanyEntity
}

