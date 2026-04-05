"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AllowRoles = exports.ALLOW_ROLES_KEY = void 0;
const common_1 = require("@nestjs/common");
exports.ALLOW_ROLES_KEY = 'allow_roles';
const AllowRoles = (...roles) => (0, common_1.SetMetadata)(exports.ALLOW_ROLES_KEY, roles);
exports.AllowRoles = AllowRoles;
