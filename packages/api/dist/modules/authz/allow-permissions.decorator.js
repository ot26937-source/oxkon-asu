"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AllowPermissions = exports.ALLOW_PERMISSIONS_KEY = void 0;
const common_1 = require("@nestjs/common");
exports.ALLOW_PERMISSIONS_KEY = 'allow_permissions';
const AllowPermissions = (...permissions) => (0, common_1.SetMetadata)(exports.ALLOW_PERMISSIONS_KEY, permissions);
exports.AllowPermissions = AllowPermissions;
