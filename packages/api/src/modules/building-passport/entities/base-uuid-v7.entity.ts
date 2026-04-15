import { ApiProperty } from '@nestjs/swagger'
import { BeforeInsert, CreateDateColumn, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import { v7 as uuidv7 } from 'uuid'

export abstract class BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid', example: '0195f995-1e26-7ab8-b4d5-7f50df4af001' })
  @PrimaryColumn('uuid')
  id!: string

  @ApiProperty({ format: 'date-time' })
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date

  @ApiProperty({ format: 'date-time' })
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date

  @BeforeInsert()
  assignId() {
    if (!this.id) {
      this.id = uuidv7()
    }
  }
}
