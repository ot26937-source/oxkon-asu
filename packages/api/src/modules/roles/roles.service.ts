import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { PermissionEntity } from '../permissions/permission.entity'
import type { CreateRoleDto } from './dto/create-role.dto'
import type { SetRolePermissionsDto } from './dto/set-role-permissions.dto'
import { RoleEntity } from './role.entity'

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(RoleEntity) private readonly rolesRepo: Repository<RoleEntity>,
    @InjectRepository(PermissionEntity) private readonly permissionsRepo: Repository<PermissionEntity>
  ) {}

  async create(dto: CreateRoleDto) {
    const existing = await this.rolesRepo.findOne({ where: { code: dto.code } })

    if (existing) {
      throw new ConflictException('Role code already exists')
    }

    const role = this.rolesRepo.create({ code: dto.code, name: dto.name })

    return this.rolesRepo.save(role)
  }

  list() {
    return this.rolesRepo.find({ relations: { permissions: true } })
  }

  async findByCode(code: string) {
    const role = await this.rolesRepo.findOne({ where: { code }, relations: { permissions: true } })

    if (!role) {
      throw new NotFoundException('Role not found')
    }

    return role
  }

  async setPermissions(roleCode: string, dto: SetRolePermissionsDto) {
    const role = await this.rolesRepo.findOne({ where: { code: roleCode }, relations: { permissions: true } })

    if (!role) {
      throw new NotFoundException('Role not found')
    }

    const permissions = await this.permissionsRepo.find({ where: { code: In(dto.permissionCodes) } })

    if (permissions.length !== dto.permissionCodes.length) {
      const found = new Set(permissions.map((p: PermissionEntity) => p.code))
      const missing = dto.permissionCodes.filter(code => !found.has(code))

      throw new NotFoundException(`Permissions not found: ${missing.join(', ')}`)
    }

    role.permissions = permissions

    return this.rolesRepo.save(role)
  }
}
