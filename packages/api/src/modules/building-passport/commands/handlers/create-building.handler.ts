import { BadRequestException } from '@nestjs/common'
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs'
import { DataSource } from 'typeorm'

import { AddressEntity } from '../../entities/address.entity'
import { AreaEntity } from '../../entities/area.entity'
import { BuildingEntity } from '../../entities/building.entity'
import { EngineeringSystemEntity } from '../../entities/engineering-system.entity'
import { SystemDetailEntity } from '../../entities/system-detail.entity'
import { StructuralElementEntity } from '../../entities/structural-element.entity'
import { StructureDetailEntity } from '../../entities/structure-detail.entity'
import { ManagementCompanyEntity } from '../../entities/management-company.entity'
import { ManagementHistoryEntity } from '../../entities/management-history.entity'
import { EngineeringSystemTypeEntity } from '../../entities/engineering-system-type.entity'
import { StructuralElementTypeEntity } from '../../entities/structural-element-type.entity'
import { CreateBuildingCommand } from '../impl/create-building.command'

@CommandHandler(CreateBuildingCommand)
export class CreateBuildingHandler implements ICommandHandler<CreateBuildingCommand> {
  constructor(private readonly dataSource: DataSource) {}

  async execute(command: CreateBuildingCommand): Promise<BuildingEntity> {
    const { dto } = command

    return await this.dataSource.transaction(async manager => {
      // 1. Get or Create Address
      let address: AddressEntity

      if (dto.addressId) {
        address = await manager.findOneByOrFail(AddressEntity, { id: dto.addressId })
      } else if (dto.address) {
        const newAddress = manager.create(AddressEntity, dto.address)

        address = await manager.save(newAddress)
      } else {
        throw new BadRequestException('Address is required (either addressId or address object)')
      }

      // 2. Create Building Root
      const buildingFields = { ...dto } as Record<string, unknown>

      delete buildingFields.addressId
      delete buildingFields.address
      delete buildingFields.area
      delete buildingFields.systems
      delete buildingFields.elements
      delete buildingFields.managementCompanyId

      const building = manager.create(BuildingEntity, {
        ...(buildingFields as Partial<BuildingEntity>),
        addressId: address.id,
        address: address
      })

      const savedBuilding = await manager.save(building)

      // 3. Create Management History entry (if company provided)
      if (dto.managementCompanyId) {
        const company = await manager.findOneByOrFail(ManagementCompanyEntity, { id: dto.managementCompanyId })

        const historyEntry = manager.create(ManagementHistoryEntity, {
          buildingId: savedBuilding.id,
          building: savedBuilding,
          companyId: company.id,
          company,
          startDate: new Date().toISOString().split('T')[0] // Default to today
        })

        await manager.save(historyEntry)
      }

      // 4. Create Area (One-to-One)
      if (dto.area) {
        const area = manager.create(AreaEntity, {
          ...dto.area,
          buildingId: savedBuilding.id,
          building: savedBuilding
        })

        await manager.save(area)
      }

      // 5. Create Engineering Systems
      if (dto.systems?.length) {
        for (const systemDto of dto.systems) {
          const systemType = await manager.findOneByOrFail(EngineeringSystemTypeEntity, { id: systemDto.typeId })

          const systemFields = { ...systemDto } as Record<string, unknown>
          const details = systemFields.details as unknown

          delete systemFields.details
          delete systemFields.buildingId

          const system = manager.create(EngineeringSystemEntity, {
            ...(systemFields as Partial<EngineeringSystemEntity>),
            buildingId: savedBuilding.id,
            typeId: systemType.id,
            building: savedBuilding,
            type: systemType
          })

          const savedSystem = await manager.save(system)

          // Create System Details
          if (Array.isArray(details) && details.length) {
            const detailEntities = details.map((detailDto: unknown) =>
              manager.create(SystemDetailEntity, {
                ...(detailDto as Partial<SystemDetailEntity>),
                engineeringSystemId: savedSystem.id,
                engineeringSystem: savedSystem
              })
            )

            await manager.save(detailEntities)
          }
        }
      }

      // 6. Create Structural Elements
      if (dto.elements?.length) {
        for (const elementDto of dto.elements) {
          const elementType = await manager.findOneByOrFail(StructuralElementTypeEntity, { id: elementDto.typeId })

          const elementFields = { ...elementDto } as Record<string, unknown>
          const details = elementFields.details as unknown

          delete elementFields.details
          delete elementFields.buildingId

          const element = manager.create(StructuralElementEntity, {
            ...(elementFields as Partial<StructuralElementEntity>),
            buildingId: savedBuilding.id,
            typeId: elementType.id,
            elementType: (elementFields.elementType as string | undefined) ?? elementType.name,
            building: savedBuilding,
            type: elementType
          })

          const savedElement = await manager.save(element)

          // Create Structure Details
          if (Array.isArray(details) && details.length) {
            const detailEntities = details.map((detailDto: unknown) =>
              manager.create(StructureDetailEntity, {
                ...(detailDto as Partial<StructureDetailEntity>),
                structuralElementId: savedElement.id,
                structuralElement: savedElement
              })
            )

            await manager.save(detailEntities)
          }
        }
      }

      return savedBuilding
    })
  }
}
