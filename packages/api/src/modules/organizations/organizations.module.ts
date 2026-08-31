import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { OrganizationEntity } from './organization.entity'
import { OrganizationController } from './organizations.controller'
import { OrganizationService } from './organizations.service'

@Module({
  imports: [TypeOrmModule.forFeature([OrganizationEntity])],
  providers: [OrganizationService],
  controllers: [OrganizationController],
  exports: [OrganizationService]
})
export class OrganizationsModule {}
