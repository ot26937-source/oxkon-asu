import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'

import { ALLOW_PERMISSIONS_KEY } from './allow-permissions.decorator'
import { ALLOW_ROLES_KEY } from './allow-roles.decorator'

type RequestWithUser = {
  user?: {
    permissions?: string[]
    roles?: string[]
  }
}

@Injectable()
export class AllowRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ALLOW_ROLES_KEY, [
      context.getHandler(),
      context.getClass()
    ])

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(ALLOW_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass()
    ])

    if (!requiredRoles?.length && !requiredPermissions?.length) {
      return true
    }

    const req = context.switchToHttp().getRequest<RequestWithUser>()
    const userRoles = req.user?.roles ?? []
    const userPermissions = req.user?.permissions ?? []

    const hasRole = requiredRoles?.some((role: string) => userRoles.includes(role)) ?? false

    const hasPermission =
      requiredPermissions?.some((permission: string) => userPermissions.includes(permission)) ?? false

    return hasRole || hasPermission
  }
}
