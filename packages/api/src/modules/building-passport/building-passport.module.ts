import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CqrsModule } from '@nestjs/cqrs'

import { AddressEntity } from './entities/address.entity'
import { AreaEntity } from './entities/area.entity'
import { BuildingEntity } from './entities/building.entity'
import { EngineeringSystemTypeEntity } from './entities/engineering-system-type.entity'
import { EngineeringSystemEntity } from './entities/engineering-system.entity'
import { ManagementCompanyEntity } from './entities/management-company.entity'
import { ManagementHistoryEntity } from './entities/management-history.entity'
import { StructuralElementTypeEntity } from './entities/structural-element-type.entity'
import { StructuralElementEntity } from './entities/structural-element.entity'
import { StructureDetailEntity } from './entities/structure-detail.entity'
import { SystemDetailEntity } from './entities/system-detail.entity'

import {
  AddressController,
  EngineeringSystemTypeController,
  ManagementCompanyController,
  StructuralElementTypeController
} from './controllers/dictionaries.controller'
import { BuildingPassportController } from './controllers/building-passport.controller'

import {
  AddressService,
  EngineeringSystemTypeService,
  ManagementCompanyService,
  StructuralElementTypeService
} from './services/dictionaries.service'

import { CreateBuildingHandler } from './commands/handlers/create-building.handler'
import { GetBuildingHandler, ListBuildingsHandler } from './queries/handlers/building.handlers'

const CommandHandlers = [CreateBuildingHandler]
const QueryHandlers = [GetBuildingHandler, ListBuildingsHandler]

const Services = [AddressService, EngineeringSystemTypeService, ManagementCompanyService, StructuralElementTypeService]

@Module({
  imports: [
    CqrsModule,
    TypeOrmModule.forFeature([
      AddressEntity,
      AreaEntity,
      BuildingEntity,
      EngineeringSystemTypeEntity,
      EngineeringSystemEntity,
      ManagementCompanyEntity,
      ManagementHistoryEntity,
      StructuralElementTypeEntity,
      StructuralElementEntity,
      StructureDetailEntity,
      SystemDetailEntity
    ])
  ],
  controllers: [
    AddressController,
    EngineeringSystemTypeController,
    ManagementCompanyController,
    StructuralElementTypeController,
    BuildingPassportController
  ],
  providers: [...Services, ...CommandHandlers, ...QueryHandlers],
  exports: [...Services]
})
export class BuildingPassportModule {}
