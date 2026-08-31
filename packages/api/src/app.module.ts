import { join } from 'node:path'

import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import type { DataSourceOptions } from 'typeorm'

import { databaseConfig } from './config/database.config'
import { validateEnv } from './config/env.validation'
import { BuildingPassportModule } from './modules/building-passport/building-passport.module'
import { DatasetModule } from './modules/dataset/dataset.module'
import { DocumentsModule } from './modules/documents/documents.module'
import { DraftingModule } from './modules/drafting/drafting.module'
import { IngestModule } from './modules/ingest/ingest.module'
import { MediaModule } from './modules/media/media.module'
import { OrganizationsModule } from './modules/organizations/organizations.module'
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
      // .env.local идёт первым и не отслеживается git — там живут секреты (ключ LLM).
      envFilePath: [join(__dirname, '../../../.env.local'), join(__dirname, '../../../.env'), '.env'],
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
    OrganizationsModule,
    IngestModule,
    DatasetModule,
    DocumentsModule,
    DraftingModule
  ],
  providers: [MockAuthMiddleware]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(MockAuthMiddleware).forRoutes('*')
  }
}
