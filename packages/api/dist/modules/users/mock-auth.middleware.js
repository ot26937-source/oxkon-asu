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
Object.defineProperty(exports, "__esModule", { value: true });
exports.MockAuthMiddleware = void 0;
const common_1 = require("@nestjs/common");
const users_service_1 = require("./users.service");
const sessions_service_1 = require("../sessions/sessions.service");
let MockAuthMiddleware = class MockAuthMiddleware {
    usersService;
    sessionsService;
    constructor(usersService, sessionsService) {
        this.usersService = usersService;
        this.sessionsService = sessionsService;
    }
    async use(req, _res, next) {
        try {
            const sessionId = req.header('x-session-id');
            if (sessionId) {
                const session = await this.sessionsService.findByIdActive(sessionId);
                if (session) {
                    const access = await this.usersService.getAccessSnapshot(session.userId);
                    req.user = access;
                    return next();
                }
            }
            const userId = req.header('x-user-id');
            if (userId) {
                req.user = await this.usersService.getAccessSnapshot(userId);
                return next();
            }
            const roles = this.parseCsvHeader(req.header('x-user-roles'));
            const permissions = this.parseCsvHeader(req.header('x-user-permissions'));
            req.user = { roles, permissions };
            return next();
        }
        catch (error) {
            return next(error);
        }
    }
    parseCsvHeader(value) {
        return (value
            ?.split(',')
            .map((v) => v.trim())
            .filter(Boolean) ?? []);
    }
};
exports.MockAuthMiddleware = MockAuthMiddleware;
exports.MockAuthMiddleware = MockAuthMiddleware = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [users_service_1.UsersService,
        sessions_service_1.SessionsService])
], MockAuthMiddleware);
