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
exports.UsersService = void 0;
const crypto_1 = require("crypto");
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const role_entity_1 = require("../roles/role.entity");
const user_entity_1 = require("./user.entity");
let UsersService = class UsersService {
    usersRepo;
    rolesRepo;
    constructor(usersRepo, rolesRepo) {
        this.usersRepo = usersRepo;
        this.rolesRepo = rolesRepo;
    }
    async onModuleInit() {
        await this.ensureAdminUser();
    }
    async create(dto) {
        const existing = await this.usersRepo.findOne({ where: { email: dto.email } });
        if (existing) {
            throw new common_1.ConflictException('Email already exists');
        }
        const user = this.usersRepo.create({
            email: dto.email,
            displayName: dto.displayName ?? null
        });
        return this.usersRepo.save(user);
    }
    list() {
        return this.usersRepo.find({ relations: { roles: true } });
    }
    async findById(id) {
        const user = await this.usersRepo.findOne({
            where: { id },
            relations: { roles: { permissions: true } }
        });
        if (!user) {
            throw new common_1.NotFoundException('User not found');
        }
        return user;
    }
    async findByEmail(email) {
        return this.usersRepo.findOne({ where: { email }, relations: { roles: { permissions: true } } });
    }
    async findByEmailForLogin(email) {
        return this.usersRepo
            .createQueryBuilder('user')
            .addSelect('user.passwordHash')
            .leftJoinAndSelect('user.roles', 'role')
            .leftJoinAndSelect('role.permissions', 'permission')
            .where('user.email = :email', { email })
            .getOne();
    }
    async verifyPassword(email, password) {
        const user = await this.findByEmailForLogin(email);
        if (!user || !user.passwordHash) {
            return null;
        }
        const ok = this.verifyPasswordHash(password, user.passwordHash);
        if (!ok) {
            return null;
        }
        return user;
    }
    async findOrCreateByEmail(email, displayName) {
        const existing = await this.findByEmail(email);
        if (existing)
            return existing;
        return this.create({ email, displayName });
    }
    async setRoles(userId, dto) {
        const user = await this.findById(userId);
        const roles = await this.rolesRepo.find({ where: { code: (0, typeorm_2.In)(dto.roleCodes) } });
        if (roles.length !== dto.roleCodes.length) {
            const found = new Set(roles.map((r) => r.code));
            const missing = dto.roleCodes.filter(code => !found.has(code));
            throw new common_1.NotFoundException(`Roles not found: ${missing.join(', ')}`);
        }
        user.roles = roles;
        return this.usersRepo.save(user);
    }
    async getAccessSnapshot(userId) {
        const user = await this.findById(userId);
        const roles = user.roles.map((role) => role.code);
        const permissions = this.collectPermissionCodes(user.roles);
        return { userId: user.id, roles, permissions };
    }
    collectPermissionCodes(roles) {
        const codes = new Set();
        roles.forEach((role) => {
            role.permissions?.forEach((permission) => codes.add(permission.code));
        });
        return [...codes];
    }
    hashPassword(password) {
        const salt = (0, crypto_1.randomBytes)(16);
        const key = (0, crypto_1.scryptSync)(password, salt, 32);
        return `${salt.toString('base64')}.${key.toString('base64')}`;
    }
    verifyPasswordHash(password, passwordHash) {
        const [saltB64, keyB64] = passwordHash.split('.', 2);
        if (!saltB64 || !keyB64) {
            return false;
        }
        const salt = Buffer.from(saltB64, 'base64');
        const expected = Buffer.from(keyB64, 'base64');
        const actual = (0, crypto_1.scryptSync)(password, salt, expected.length);
        return expected.length === actual.length && (0, crypto_1.timingSafeEqual)(expected, actual);
    }
    async ensureAdminUser() {
        const email = 'admin@vuexy.com';
        const displayName = 'Admin';
        const password = 'admin';
        const existing = await this.findByEmailForLogin(email);
        if (existing) {
            if (!existing.passwordHash) {
                existing.passwordHash = this.hashPassword(password);
                await this.usersRepo.save(existing);
            }
            return;
        }
        const created = await this.create({ email, displayName });
        created.passwordHash = this.hashPassword(password);
        await this.usersRepo.save(created);
    }
};
exports.UsersService = UsersService;
exports.UsersService = UsersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(user_entity_1.UserEntity)),
    __param(1, (0, typeorm_1.InjectRepository)(role_entity_1.RoleEntity)),
    __metadata("design:paramtypes", [Function, Function])
], UsersService);
