import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'

import { AllowRoles } from '../authz/allow-roles.decorator'
import { AllowPermissions } from '../authz/allow-permissions.decorator'
import { CreateUserDto } from './dto/create-user.dto'
import { SetUserRolesDto } from './dto/set-user-roles.dto'
import { UsersService } from './users.service'

@Controller('users')
@AllowRoles('admin')
@ApiTags('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto)
  }

  @Get()
  @AllowPermissions('users.read')
  list() {
    return this.usersService.list()
  }

  @Get(':id')
  @AllowPermissions('users.read')
  findById(@Param('id') id: string) {
    return this.usersService.findById(id)
  }

  @Get(':id/access')
  @AllowPermissions('users.read')
  getAccess(@Param('id') id: string) {
    return this.usersService.getAccessSnapshot(id)
  }

  @Put(':id/roles')
  setRoles(@Param('id') id: string, @Body() dto: SetUserRolesDto) {
    return this.usersService.setRoles(id, dto)
  }
}
