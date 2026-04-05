import { Column, Entity, ManyToMany, PrimaryGeneratedColumn, Unique } from 'typeorm'

import { RoleEntity } from '../roles/role.entity'

@Entity({ name: 'permissions' })
@Unique(['code'])
export class PermissionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ type: 'varchar', length: 96 })
  code!: string

  @Column({ type: 'varchar', length: 240, nullable: true })
  description!: string | null

  @ManyToMany(() => RoleEntity, (role: RoleEntity) => role.permissions)
  roles!: RoleEntity[]
}
