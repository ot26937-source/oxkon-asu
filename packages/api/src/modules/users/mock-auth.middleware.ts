import type { NextFunction, Request, Response } from 'express'
import { Injectable, NestMiddleware } from '@nestjs/common'

import { UsersService } from './users.service'

type UserContext = {
  id?: string
  permissions?: string[]
  roles?: string[]
}

type RequestWithUser = Request & { user?: UserContext }

@Injectable()
export class MockAuthMiddleware implements NestMiddleware {
  constructor(private readonly usersService: UsersService) {}

  async use(req: RequestWithUser, _res: Response, next: NextFunction) {
    try {
      const userId = req.header('x-user-id')

      if (userId) {
        req.user = await this.usersService.getAccessSnapshot(userId)

        return next()
      }

      const roles = this.parseCsvHeader(req.header('x-user-roles'))
      const permissions = this.parseCsvHeader(req.header('x-user-permissions'))

      req.user = { roles, permissions }

      return next()
    } catch (error) {
      return next(error as Error)
    }
  }

  private parseCsvHeader(value: string | undefined | null) {
    return (
      value
        ?.split(',')
        .map((v: string) => v.trim())
        .filter(Boolean) ?? []
    )
  }
}
