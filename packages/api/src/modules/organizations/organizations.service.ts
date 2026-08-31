import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'

import { BaseService } from '../../common/base.service'
import { OrganizationEntity } from './organization.entity'

@Injectable()
export class OrganizationService extends BaseService<OrganizationEntity> {
  constructor(
    @InjectRepository(OrganizationEntity)
    repository: Repository<OrganizationEntity>
  ) {
    super(repository)
  }
}
