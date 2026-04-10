import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { RoleEntity } from '../roles/role.entity'
import { UserEntity } from './user.entity'
import { AuthController, UsersController } from './users.controller'
import { UsersService } from './users.service'

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, RoleEntity])],
  providers: [UsersService],
  controllers: [AuthController, UsersController],
  exports: [UsersService]
})
export class UsersModule {}
