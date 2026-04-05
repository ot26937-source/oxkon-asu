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
exports.RolesService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const permission_entity_1 = require("../permissions/permission.entity");
const role_entity_1 = require("./role.entity");
let RolesService = class RolesService {
    rolesRepo;
    permissionsRepo;
    constructor(rolesRepo, permissionsRepo) {
        this.rolesRepo = rolesRepo;
        this.permissionsRepo = permissionsRepo;
    }
    async create(dto) {
        const existing = await this.rolesRepo.findOne({ where: { code: dto.code } });
        if (existing) {
            throw new common_1.ConflictException('Role code already exists');
        }
        const role = this.rolesRepo.create({ code: dto.code, name: dto.name });
        return this.rolesRepo.save(role);
    }
    list() {
        return this.rolesRepo.find({ relations: { permissions: true } });
    }
    async findByCode(code) {
        const role = await this.rolesRepo.findOne({ where: { code }, relations: { permissions: true } });
        if (!role) {
            throw new common_1.NotFoundException('Role not found');
        }
        return role;
    }
    async setPermissions(roleCode, dto) {
        const role = await this.rolesRepo.findOne({ where: { code: roleCode }, relations: { permissions: true } });
        if (!role) {
            throw new common_1.NotFoundException('Role not found');
        }
        const permissions = await this.permissionsRepo.find({ where: { code: (0, typeorm_2.In)(dto.permissionCodes) } });
        if (permissions.length !== dto.permissionCodes.length) {
            const found = new Set(permissions.map((p) => p.code));
            const missing = dto.permissionCodes.filter(code => !found.has(code));
            throw new common_1.NotFoundException(`Permissions not found: ${missing.join(', ')}`);
        }
        role.permissions = permissions;
        return this.rolesRepo.save(role);
    }
};
exports.RolesService = RolesService;
exports.RolesService = RolesService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(role_entity_1.RoleEntity)),
    __param(1, (0, typeorm_1.InjectRepository)(permission_entity_1.PermissionEntity)),
    __metadata("design:paramtypes", [Function, Function])
], RolesService);
