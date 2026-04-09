import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { AuthzModule } from './modules/authz/authz.module'
import { PermissionEntity } from './modules/permissions/permission.entity'
import { PermissionsModule } from './modules/permissions/permissions.module'
import { RoleEntity } from './modules/roles/role.entity'
import { RolesModule } from './modules/roles/roles.module'
import { SessionEntity } from './modules/sessions/session.entity'
import { SessionsModule } from './modules/sessions/sessions.module'
import { UserEntity } from './modules/users/user.entity'
import { MockAuthMiddleware } from './modules/users/mock-auth.middleware'
import { UsersModule } from './modules/users/users.module'

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'sqljs',
      location: process.env.DB_PATH ?? 'api',
      autoSave: true,
      entities: [UserEntity, RoleEntity, PermissionEntity, SessionEntity],
      synchronize: true
    }),
    AuthzModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    SessionsModule
  ],
  providers: [MockAuthMiddleware]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(MockAuthMiddleware).forRoutes('*')
  }
}
