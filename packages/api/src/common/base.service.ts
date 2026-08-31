import { NotFoundException } from '@nestjs/common'
import type { DeepPartial, FindOptionsWhere, Repository } from 'typeorm'

import type { BaseUuidV7Entity } from '../modules/building-passport/entities/base-uuid-v7.entity'

export abstract class BaseService<T extends BaseUuidV7Entity> {
  protected constructor(protected readonly repository: Repository<T>) {}

  async findAll(): Promise<T[]> {
    return this.repository.find()
  }

  async findOne(id: string): Promise<T> {
    const entity = await this.repository.findOne({
      where: { id } as unknown as FindOptionsWhere<T>
    })

    if (!entity) {
      throw new NotFoundException(`Entity with id ${id} not found`)
    }

    return entity
  }

  async create(dto: DeepPartial<T>): Promise<T> {
    const entity = this.repository.create(dto)

    return this.repository.save(entity)
  }

  async update(id: string, dto: DeepPartial<T>): Promise<T> {
    const entity = await this.findOne(id)

    // DTO от plainToClass несёт все декорированные поля как own-свойства; отсутствующие в запросе
    // приходят undefined и затирают уже сохранённые значения при Object.assign.
    Object.assign(entity, Object.fromEntries(Object.entries(dto).filter(([, value]) => value !== undefined)))

    return this.repository.save(entity)
  }

  async remove(id: string): Promise<void> {
    const entity = await this.findOne(id)

    await this.repository.remove(entity)
  }
}
