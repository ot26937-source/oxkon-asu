import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'

import { UserEntity } from '../users/user.entity'

@Entity({ name: 'sessions' })
@Index('idx_sessions_userId', ['userId'])
@Index('idx_sessions_user_deviceId', ['userId', 'deviceId'])
export class SessionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'uuid' })
  userId!: string

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId', referencedColumnName: 'id' })
  user!: UserEntity

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt!: Date | null

  @Column({ type: 'varchar', length: 255, nullable: true })
  userAgent!: string | null

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: string | null

  @Column({ type: 'varchar', length: 255, nullable: true })
  deviceName!: string | null

  @Column({ type: 'varchar', length: 64, nullable: true })
  deviceId!: string | null
}
