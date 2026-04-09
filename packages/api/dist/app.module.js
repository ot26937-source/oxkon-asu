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
const authz_module_1 = require("./modules/authz/authz.module");
const permission_entity_1 = require("./modules/permissions/permission.entity");
const permissions_module_1 = require("./modules/permissions/permissions.module");
const role_entity_1 = require("./modules/roles/role.entity");
const roles_module_1 = require("./modules/roles/roles.module");
const session_entity_1 = require("./modules/sessions/session.entity");
const sessions_module_1 = require("./modules/sessions/sessions.module");
const user_entity_1 = require("./modules/users/user.entity");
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
                type: 'sqljs',
                location: process.env.DB_PATH ?? 'api',
                autoSave: true,
                entities: [user_entity_1.UserEntity, role_entity_1.RoleEntity, permission_entity_1.PermissionEntity, session_entity_1.SessionEntity],
                synchronize: true
            }),
            authz_module_1.AuthzModule,
            users_module_1.UsersModule,
            roles_module_1.RolesModule,
            permissions_module_1.PermissionsModule,
            sessions_module_1.SessionsModule
        ],
        providers: [mock_auth_middleware_1.MockAuthMiddleware]
    })
], AppModule);
