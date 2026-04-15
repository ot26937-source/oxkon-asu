import { NotFoundException } from '@nestjs/common'
import type { Repository } from 'typeorm'

import { BaseService } from '../../src/common/base.service'
import { BaseUuidV7Entity } from '../../src/modules/building-passport/entities/base-uuid-v7.entity'

class TestEntity extends BaseUuidV7Entity {
  value!: string
}

class TestService extends BaseService<TestEntity> {
  constructor(repository: Repository<TestEntity>) {
    super(repository)
  }
}

describe('BaseService', () => {
  test('findOne throws NotFoundException when entity not found', async () => {
    const repo = {
      findOne: jest.fn().mockResolvedValue(null)
    } as unknown as Repository<TestEntity>

    const service = new TestService(repo)

    await expect(service.findOne('0195f995-1e26-7ab8-b4d5-7f50df4af001')).rejects.toBeInstanceOf(NotFoundException)
  })

  test('create delegates to repository.create and repository.save', async () => {
    const entity = new TestEntity()

    entity.value = 'x'

    const repo = {
      create: jest.fn().mockReturnValue(entity),
      save: jest.fn().mockResolvedValue(entity)
    } as unknown as Repository<TestEntity>

    const service = new TestService(repo)

    const saved = await service.create({ value: 'x' })

    expect(repo.create).toHaveBeenCalledWith({ value: 'x' })
    expect(repo.save).toHaveBeenCalledWith(entity)
    expect(saved).toBe(entity)
  })
})
