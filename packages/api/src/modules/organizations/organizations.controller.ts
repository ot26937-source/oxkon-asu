import { Body, Controller, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { BaseController } from '../../common/base.controller'
import { OrganizationEntity } from './organization.entity'
import { CreateOrganizationDto } from './dto/create-organization.dto'
import { UpdateOrganizationDto } from './dto/update-organization.dto'
import { OrganizationService } from './organizations.service'

@ApiTags('organizations')
@Controller('organizations')
export class OrganizationController extends BaseController<OrganizationEntity> {
  constructor(service: OrganizationService) {
    super(service)
  }

  @Post()
  @ApiOperation({ summary: 'Create new' })
  @ApiResponse({ status: 201, description: 'The entity has been successfully created.' })
  create(@Body() dto: CreateOrganizationDto): Promise<OrganizationEntity> {
    return this.service.create(dto)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update existing' })
  @ApiResponse({ status: 200, description: 'The entity has been successfully updated.' })
  @ApiResponse({ status: 404, description: 'Entity not found.' })
  update(
    @Param('id', new ParseUUIDPipe({ version: '7' })) id: string,
    @Body() dto: UpdateOrganizationDto
  ): Promise<OrganizationEntity> {
    return this.service.update(id, dto)
  }
}
