import { SetMetadata } from '@nestjs/common'

export const ALLOW_ROLES_KEY = 'allow_roles'

export const AllowRoles = (...roles: string[]) => SetMetadata(ALLOW_ROLES_KEY, roles)
