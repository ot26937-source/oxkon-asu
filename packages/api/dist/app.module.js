"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const building_passport_module_1 = require("./modules/building-passport/building-passport.module");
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
            typeorm_1.TypeOrmModule.forRoot({
                type: 'postgres',
                host: process.env.DB_HOST ?? '127.0.0.1',
                port: Number(process.env.DB_PORT ?? 5432),
                username: process.env.DB_USER ?? 'postgres',
                password: process.env.DB_PASSWORD ?? 'postgres',
                database: process.env.DB_NAME ?? 'vuexy_api',
                ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
                autoLoadEntities: true,
                synchronize: process.env.DB_SYNCHRONIZE !== 'false',
                logging: process.env.DB_LOGGING === 'true'
            }),
            authz_module_1.AuthzModule,
            users_module_1.UsersModule,
            roles_module_1.RolesModule,
            permissions_module_1.PermissionsModule,
            sessions_module_1.SessionsModule,
            building_passport_module_1.BuildingPassportModule
        ],
        providers: [mock_auth_middleware_1.MockAuthMiddleware]
    })
], AppModule);
