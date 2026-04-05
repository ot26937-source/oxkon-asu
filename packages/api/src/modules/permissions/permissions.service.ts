import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import type { CreatePermissionDto } from './dto/create-permission.dto'
import { PermissionEntity } from './permission.entity'

@Injectable()
export class PermissionsService {
  constructor(@InjectRepository(PermissionEntity) private readonly permissionsRepo: Repository<PermissionEntity>) {}

  async create(dto: CreatePermissionDto) {
    const existing = await this.permissionsRepo.findOne({ where: { code: dto.code } })

    if (existing) {
      throw new ConflictException('Permission code already exists')
    }

    const permission = this.permissionsRepo.create({ code: dto.code, description: dto.description ?? null })

    return this.permissionsRepo.save(permission)
  }

  list() {
    return this.permissionsRepo.find()
  }

  async findByCode(code: string) {
    const permission = await this.permissionsRepo.findOne({ where: { code } })

    if (!permission) {
      throw new NotFoundException('Permission not found')
    }

    return permission
  }
}
