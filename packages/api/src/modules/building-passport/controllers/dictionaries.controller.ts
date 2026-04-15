import { Controller } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'

import { BaseController } from '../../../common/base.controller'
import { EngineeringSystemTypeEntity } from '../entities/engineering-system-type.entity'
import { StructuralElementTypeEntity } from '../entities/structural-element-type.entity'
import { ManagementCompanyEntity } from '../entities/management-company.entity'
import { AddressEntity } from '../entities/address.entity'
import { 
  EngineeringSystemTypeService, 
  StructuralElementTypeService, 
  ManagementCompanyService, 
  AddressService 
} from '../services/dictionaries.service'

@ApiTags('building-passport/dictionaries/system-types')
@Controller('building-passport/dictionaries/system-types')
export class EngineeringSystemTypeController extends BaseController<EngineeringSystemTypeEntity> {
  constructor(service: EngineeringSystemTypeService) {
    super(service)
  }
}

@ApiTags('building-passport/dictionaries/element-types')
@Controller('building-passport/dictionaries/element-types')
export class StructuralElementTypeController extends BaseController<StructuralElementTypeEntity> {
  constructor(service: StructuralElementTypeService) {
    super(service)
  }
}

@ApiTags('building-passport/dictionaries/management-companies')
@Controller('building-passport/dictionaries/management-companies')
export class ManagementCompanyController extends BaseController<ManagementCompanyEntity> {
  constructor(service: ManagementCompanyService) {
    super(service)
  }
}

@ApiTags('building-passport/addresses')
@Controller('building-passport/addresses')
export class AddressController extends BaseController<AddressEntity> {
  constructor(service: AddressService) {
    super(service)
  }
}
