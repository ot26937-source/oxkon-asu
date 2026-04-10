import { Column, Entity, JoinTable, ManyToMany, PrimaryGeneratedColumn, Unique } from 'typeorm'

import { RoleEntity } from '../roles/role.entity'

@Entity({ name: 'users' })
@Unique(['email'])
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'varchar', length: 320 })
  email!: string

  @Column({ type: 'varchar', length: 120, nullable: true })
  displayName!: string | null

  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  passwordHash!: string | null

  @ManyToMany(() => RoleEntity, (role: RoleEntity) => role.users, { cascade: false })
  @JoinTable({
    name: 'user_roles',
    joinColumn: { name: 'userId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'roleId', referencedColumnName: 'id' }
  })
  roles!: RoleEntity[]
}
