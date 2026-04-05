import { SetMetadata } from '@nestjs/common'

export const ALLOW_PERMISSIONS_KEY = 'allow_permissions'

export const AllowPermissions = (...permissions: string[]) => SetMetadata(ALLOW_PERMISSIONS_KEY, permissions)
