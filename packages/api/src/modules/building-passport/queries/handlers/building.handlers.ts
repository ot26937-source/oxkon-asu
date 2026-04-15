import { IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { NotFoundException } from '@nestjs/common'

import { BuildingEntity } from '../../entities/building.entity'
import { GetBuildingQuery, ListBuildingsQuery } from '../impl/building.queries'

@QueryHandler(GetBuildingQuery)
export class GetBuildingHandler implements IQueryHandler<GetBuildingQuery> {
  constructor(
    @InjectRepository(BuildingEntity)
    private readonly buildingRepo: Repository<BuildingEntity>
  ) {}

  async execute(query: GetBuildingQuery): Promise<BuildingEntity> {
    const building = await this.buildingRepo.findOne({
      where: { id: query.id },
      relations: {
        address: true,
        area: true,
        managementHistory: {
          company: true
        },
        engineeringSystems: {
          type: true,
          details: true
        },
        structuralElements: {
          type: true,
          details: true
        }
      }
    })

    if (!building) {
      throw new NotFoundException(`Building with ID ${query.id} not found`)
    }

    return building
  }
}

@QueryHandler(ListBuildingsQuery)
export class ListBuildingsHandler implements IQueryHandler<ListBuildingsQuery> {
  constructor(
    @InjectRepository(BuildingEntity)
    private readonly buildingRepo: Repository<BuildingEntity>
  ) {}

  async execute(): Promise<BuildingEntity[]> {
    return this.buildingRepo.find({
      relations: {
        address: true,
        managementHistory: {
          company: true
        }
      }
    })
  }
}
