"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UsersController = exports.AuthController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const allow_roles_decorator_1 = require("../authz/allow-roles.decorator");
const allow_permissions_decorator_1 = require("../authz/allow-permissions.decorator");
const create_user_dto_1 = require("./dto/create-user.dto");
const set_user_roles_dto_1 = require("./dto/set-user-roles.dto");
const users_service_1 = require("./users.service");
let AuthController = class AuthController {
    usersService;
    constructor(usersService) {
        this.usersService = usersService;
    }
    async login(body) {
        const email = typeof body?.email === 'string' ? body.email : null;
        const password = typeof body?.password === 'string' ? body.password : null;
        if (!email || !password) {
            throw new common_1.BadRequestException('Missing email or password');
        }
        const user = await this.usersService.verifyPassword(email, password);
        if (!user) {
            throw new common_1.UnauthorizedException('Email or password is invalid');
        }
        return {
            id: user.id,
            name: user.displayName ?? user.email,
            email: user.email,
            image: null
        };
    }
};
exports.AuthController = AuthController;
__decorate([
    (0, common_1.Post)('login'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "login", null);
exports.AuthController = AuthController = __decorate([
    (0, common_1.Controller)(),
    (0, swagger_1.ApiTags)('auth'),
    __metadata("design:paramtypes", [users_service_1.UsersService])
], AuthController);
let UsersController = class UsersController {
    usersService;
    constructor(usersService) {
        this.usersService = usersService;
    }
    create(dto) {
        return this.usersService.create(dto);
    }
    list() {
        return this.usersService.list();
    }
    findById(id) {
        return this.usersService.findById(id);
    }
    getAccess(id) {
        return this.usersService.getAccessSnapshot(id);
    }
    setRoles(id, dto) {
        return this.usersService.setRoles(id, dto);
    }
};
exports.UsersController = UsersController;
__decorate([
    (0, common_1.Post)(),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_user_dto_1.CreateUserDto]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "create", null);
__decorate([
    (0, common_1.Get)(),
    (0, allow_permissions_decorator_1.AllowPermissions)('users.read'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "list", null);
__decorate([
    (0, common_1.Get)(':id'),
    (0, allow_permissions_decorator_1.AllowPermissions)('users.read'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "findById", null);
__decorate([
    (0, common_1.Get)(':id/access'),
    (0, allow_permissions_decorator_1.AllowPermissions)('users.read'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "getAccess", null);
__decorate([
    (0, common_1.Put)(':id/roles'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, set_user_roles_dto_1.SetUserRolesDto]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "setRoles", null);
exports.UsersController = UsersController = __decorate([
    (0, common_1.Controller)('users'),
    (0, allow_roles_decorator_1.AllowRoles)('admin'),
    (0, swagger_1.ApiTags)('users'),
    __metadata("design:paramtypes", [users_service_1.UsersService])
], UsersController);
