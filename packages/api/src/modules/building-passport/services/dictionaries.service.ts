import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'

import { BaseService } from '../../../common/base.service'
import { EngineeringSystemTypeEntity } from '../entities/engineering-system-type.entity'
import { StructuralElementTypeEntity } from '../entities/structural-element-type.entity'
import { ManagementCompanyEntity } from '../entities/management-company.entity'
import { AddressEntity } from '../entities/address.entity'

@Injectable()
export class EngineeringSystemTypeService extends BaseService<EngineeringSystemTypeEntity> {
  constructor(
    @InjectRepository(EngineeringSystemTypeEntity)
    repository: Repository<EngineeringSystemTypeEntity>
  ) {
    super(repository)
  }
}

@Injectable()
export class StructuralElementTypeService extends BaseService<StructuralElementTypeEntity> {
  constructor(
    @InjectRepository(StructuralElementTypeEntity)
    repository: Repository<StructuralElementTypeEntity>
  ) {
    super(repository)
  }
}

@Injectable()
export class ManagementCompanyService extends BaseService<ManagementCompanyEntity> {
  constructor(
    @InjectRepository(ManagementCompanyEntity)
    repository: Repository<ManagementCompanyEntity>
  ) {
    super(repository)
  }
}

@Injectable()
export class AddressService extends BaseService<AddressEntity> {
  constructor(
    @InjectRepository(AddressEntity)
    repository: Repository<AddressEntity>
  ) {
    super(repository)
  }
}
