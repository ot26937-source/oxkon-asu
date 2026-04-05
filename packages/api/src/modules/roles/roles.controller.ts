import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'

import { AllowRoles } from '../authz/allow-roles.decorator'
import { CreateRoleDto } from './dto/create-role.dto'
import { SetRolePermissionsDto } from './dto/set-role-permissions.dto'
import { RolesService } from './roles.service'

@Controller('roles')
@AllowRoles('admin')
@ApiTags('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post()
  create(@Body() dto: CreateRoleDto) {
    return this.rolesService.create(dto)
  }

  @Get()
  list() {
    return this.rolesService.list()
  }

  @Get(':code')
  findByCode(@Param('code') code: string) {
    return this.rolesService.findByCode(code)
  }

  @Put(':code/permissions')
  setPermissions(@Param('code') code: string, @Body() dto: SetRolePermissionsDto) {
    return this.rolesService.setPermissions(code, dto)
  }
}
