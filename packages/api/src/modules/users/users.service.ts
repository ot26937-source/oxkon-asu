import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import type { PermissionEntity } from '../permissions/permission.entity'
import { RoleEntity } from '../roles/role.entity'
import type { CreateUserDto } from './dto/create-user.dto'
import type { SetUserRolesDto } from './dto/set-user-roles.dto'
import { UserEntity } from './user.entity'

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity) private readonly usersRepo: Repository<UserEntity>,
    @InjectRepository(RoleEntity) private readonly rolesRepo: Repository<RoleEntity>
  ) {}

  async create(dto: CreateUserDto) {
    const existing = await this.usersRepo.findOne({ where: { email: dto.email } })

    if (existing) {
      throw new ConflictException('Email already exists')
    }

    const user = this.usersRepo.create({
      email: dto.email,
      displayName: dto.displayName ?? null
    })

    return this.usersRepo.save(user)
  }

  list() {
    return this.usersRepo.find({ relations: { roles: true } })
  }

  async findById(id: string) {
    const user = await this.usersRepo.findOne({
      where: { id },
      relations: { roles: { permissions: true } }
    })

    if (!user) {
      throw new NotFoundException('User not found')
    }

    return user
  }

  async findByEmail(email: string) {
    return this.usersRepo.findOne({ where: { email }, relations: { roles: { permissions: true } } })
  }

  async findOrCreateByEmail(email: string, displayName?: string) {
    const existing = await this.findByEmail(email)

    if (existing) return existing

    return this.create({ email, displayName })
  }

  async setRoles(userId: string, dto: SetUserRolesDto) {
    const user = await this.findById(userId)
    const roles = await this.rolesRepo.find({ where: { code: In(dto.roleCodes) } })

    if (roles.length !== dto.roleCodes.length) {
      const found = new Set(roles.map((r: RoleEntity) => r.code))
      const missing = dto.roleCodes.filter(code => !found.has(code))

      throw new NotFoundException(`Roles not found: ${missing.join(', ')}`)
    }

    user.roles = roles

    return this.usersRepo.save(user)
  }

  async getAccessSnapshot(userId: string) {
    const user = await this.findById(userId)
    const roles = user.roles.map((role: RoleEntity) => role.code)
    const permissions = this.collectPermissionCodes(user.roles)

    return { userId: user.id, roles, permissions }
  }

  private collectPermissionCodes(roles: RoleEntity[]) {
    const codes = new Set<string>()

    roles.forEach((role: RoleEntity) => {
      role.permissions?.forEach((permission: PermissionEntity) => codes.add(permission.code))
    })

    return [...codes]
  }
}
