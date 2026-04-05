import { Body, Controller, Get, Param, Post } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'

import { AllowRoles } from '../authz/allow-roles.decorator'
import { CreatePermissionDto } from './dto/create-permission.dto'
import { PermissionsService } from './permissions.service'

@Controller('permissions')
@AllowRoles('admin')
@ApiTags('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Post()
  create(@Body() dto: CreatePermissionDto) {
    return this.permissionsService.create(dto)
  }

  @Get()
  list() {
    return this.permissionsService.list()
  }

  @Get(':code')
  findByCode(@Param('code') code: string) {
    return this.permissionsService.findByCode(code)
  }
}
