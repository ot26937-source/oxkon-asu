import { Column, Entity, JoinTable, ManyToMany, PrimaryGeneratedColumn, Unique } from 'typeorm'

import { PermissionEntity } from '../permissions/permission.entity'
import { UserEntity } from '../users/user.entity'

@Entity({ name: 'roles' })
@Unique(['code'])
export class RoleEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'varchar', length: 64 })
  code!: string

  @Column({ type: 'varchar', length: 120 })
  name!: string

  @ManyToMany(() => UserEntity, (user: UserEntity) => user.roles)
  users!: UserEntity[]

  @ManyToMany(() => PermissionEntity, (permission: PermissionEntity) => permission.roles)
  @JoinTable({
    name: 'role_permissions',
    joinColumn: { name: 'roleId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'permissionId', referencedColumnName: 'id' }
  })
  permissions!: PermissionEntity[]
}
