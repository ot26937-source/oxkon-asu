import { randomBytes, scryptSync, timingSafeEqual } from 'crypto'

import { ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import type { PermissionEntity } from '../permissions/permission.entity'
import { RoleEntity } from '../roles/role.entity'
import type { CreateUserDto } from './dto/create-user.dto'
import type { SetUserRolesDto } from './dto/set-user-roles.dto'
import { UserEntity } from './user.entity'

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(
    @InjectRepository(UserEntity) private readonly usersRepo: Repository<UserEntity>,
    @InjectRepository(RoleEntity) private readonly rolesRepo: Repository<RoleEntity>
  ) {}

  async onModuleInit() {
    await this.ensureAdminUser()
  }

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

  async findByEmailForLogin(email: string) {
    return this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.roles', 'role')
      .leftJoinAndSelect('role.permissions', 'permission')
      .where('user.email = :email', { email })
      .getOne()
  }

  async verifyPassword(email: string, password: string) {
    const user = await this.findByEmailForLogin(email)

    if (!user || !user.passwordHash) {
      return null
    }

    const ok = this.verifyPasswordHash(password, user.passwordHash)

    if (!ok) {
      return null
    }

    return user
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

  private hashPassword(password: string) {
    const salt = randomBytes(16)
    const key = scryptSync(password, salt, 32)

    return `${salt.toString('base64')}.${key.toString('base64')}`
  }

  private verifyPasswordHash(password: string, passwordHash: string) {
    const [saltB64, keyB64] = passwordHash.split('.', 2)

    if (!saltB64 || !keyB64) {
      return false
    }

    const salt = Buffer.from(saltB64, 'base64')
    const expected = Buffer.from(keyB64, 'base64')
    const actual = scryptSync(password, salt, expected.length)

    return expected.length === actual.length && timingSafeEqual(expected, actual)
  }

  private async ensureAdminUser() {
    const email = 'admin@vuexy.com'
    const displayName = 'Admin'
    const password = 'admin'

    const existing = await this.findByEmailForLogin(email)

    if (existing) {
      if (!existing.passwordHash) {
        existing.passwordHash = this.hashPassword(password)
        await this.usersRepo.save(existing)
      }

      return
    }

    const created = await this.create({ email, displayName })

    created.passwordHash = this.hashPassword(password)
    await this.usersRepo.save(created)
  }
}
