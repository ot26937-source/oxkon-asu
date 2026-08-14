import { join } from 'node:path'

import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import type { DataSourceOptions } from 'typeorm'

import { databaseConfig } from './config/database.config'
import { validateEnv } from './config/env.validation'
import { BuildingPassportModule } from './modules/building-passport/building-passport.module'
import { IngestModule } from './modules/ingest/ingest.module'
import { MediaModule } from './modules/media/media.module'
import { AuthzModule } from './modules/authz/authz.module'
import { PermissionsModule } from './modules/permissions/permissions.module'
import { RolesModule } from './modules/roles/roles.module'
import { SessionsModule } from './modules/sessions/sessions.module'
import { MockAuthMiddleware } from './modules/users/mock-auth.middleware'
import { UsersModule } from './modules/users/users.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: [join(__dirname, '../../../.env'), '.env'],
      load: [databaseConfig],
      validate: validateEnv
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => config.getOrThrow<DataSourceOptions>('database')
    }),
    AuthzModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    SessionsModule,
    BuildingPassportModule,
    MediaModule,
    IngestModule
  ],
  providers: [MockAuthMiddleware]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(MockAuthMiddleware).forRoutes('*')
  }
}
