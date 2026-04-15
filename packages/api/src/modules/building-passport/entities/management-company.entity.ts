import { ApiProperty } from '@nestjs/swagger'
import { IsNotEmpty, IsString, Length } from 'class-validator'
import { Column, Entity, Index, OneToMany } from 'typeorm'

import { BaseUuidV7Entity } from './base-uuid-v7.entity'
import { ManagementHistoryEntity } from './management-history.entity'

@Entity({ name: 'management_companies' })
@Index(['name'], { unique: true })
export class ManagementCompanyEntity extends BaseUuidV7Entity {
  @ApiProperty({ example: 'УК Пента', maxLength: 180 })
  @IsString()
  @IsNotEmpty()
  @Length(2, 180)
  @Column({ type: 'varchar', length: 180 })
  name!: string

  @OneToMany(() => ManagementHistoryEntity, (history: ManagementHistoryEntity) => history.company)
  history!: ManagementHistoryEntity[]
}

