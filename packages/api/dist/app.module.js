"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const node_path_1 = require("node:path");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const typeorm_1 = require("@nestjs/typeorm");
const database_config_1 = require("./config/database.config");
const env_validation_1 = require("./config/env.validation");
const building_passport_module_1 = require("./modules/building-passport/building-passport.module");
const dataset_module_1 = require("./modules/dataset/dataset.module");
const documents_module_1 = require("./modules/documents/documents.module");
const drafting_module_1 = require("./modules/drafting/drafting.module");
const ingest_module_1 = require("./modules/ingest/ingest.module");
const media_module_1 = require("./modules/media/media.module");
const organizations_module_1 = require("./modules/organizations/organizations.module");
const authz_module_1 = require("./modules/authz/authz.module");
const permissions_module_1 = require("./modules/permissions/permissions.module");
const roles_module_1 = require("./modules/roles/roles.module");
const sessions_module_1 = require("./modules/sessions/sessions.module");
const mock_auth_middleware_1 = require("./modules/users/mock-auth.middleware");
const users_module_1 = require("./modules/users/users.module");
let AppModule = class AppModule {
    configure(consumer) {
        consumer.apply(mock_auth_middleware_1.MockAuthMiddleware).forRoutes('*');
    }
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({
                isGlobal: true,
                cache: true,
                // .env.local идёт первым и не отслеживается git — там живут секреты (ключ LLM).
                envFilePath: [(0, node_path_1.join)(__dirname, '../../../.env.local'), (0, node_path_1.join)(__dirname, '../../../.env'), '.env'],
                load: [database_config_1.databaseConfig],
                validate: env_validation_1.validateEnv
            }),
            typeorm_1.TypeOrmModule.forRootAsync({
                inject: [config_1.ConfigService],
                useFactory: (config) => config.getOrThrow('database')
            }),
            authz_module_1.AuthzModule,
            users_module_1.UsersModule,
            roles_module_1.RolesModule,
            permissions_module_1.PermissionsModule,
            sessions_module_1.SessionsModule,
            building_passport_module_1.BuildingPassportModule,
            media_module_1.MediaModule,
            organizations_module_1.OrganizationsModule,
            ingest_module_1.IngestModule,
            dataset_module_1.DatasetModule,
            documents_module_1.DocumentsModule,
            drafting_module_1.DraftingModule
        ],
        providers: [mock_auth_middleware_1.MockAuthMiddleware]
    })
], AppModule);
