import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Put, UnauthorizedException } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'

import { AllowRoles } from '../authz/allow-roles.decorator'
import { AllowPermissions } from '../authz/allow-permissions.decorator'
import { CreateUserDto } from './dto/create-user.dto'
import { SetUserRolesDto } from './dto/set-user-roles.dto'
import { UsersService } from './users.service'

@Controller()
@ApiTags('auth')
export class AuthController {
  constructor(private readonly usersService: UsersService) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { email?: unknown; password?: unknown }) {
    const email = typeof body?.email === 'string' ? body.email : null
    const password = typeof body?.password === 'string' ? body.password : null

    if (!email || !password) {
      throw new BadRequestException('Missing email or password')
    }

    const user = await this.usersService.verifyPassword(email, password)

    if (!user) {
      throw new UnauthorizedException('Email or password is invalid')
    }

    return {
      id: user.id,
      name: user.displayName ?? user.email,
      email: user.email,
      image: null
    }
  }
}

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
