import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Req } from '@nestjs/common'
import type { Request } from 'express'

import { SessionsService } from './sessions.service'
import { UsersService } from '../users/users.service'

type RequestWithUser = Request & { user?: { userId?: string } }

@Controller('sessions')
export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly usersService: UsersService
  ) {}

  @Get()
  async list(@Req() req: RequestWithUser) {
    const userId = req.user?.userId

    if (!userId) {
      return []
    }

    return this.sessionsService.listActiveByUser(userId)
  }

  @Delete(':id')
  async revoke(@Param('id') id: string, @Req() req: RequestWithUser) {
    const userId = req.user?.userId

    if (!userId) {
      return { error: 'Unauthorized' }
    }

    await this.sessionsService.revoke(id, userId)

    return { ok: true }
  }

  @Post('ensure')
  @HttpCode(200)
  async ensure(
    @Req() req: Request,
    @Headers('x-user-id') xUserId?: string | null,
    @Body()
    body?: {
      userId?: string
      email?: string
      displayName?: string | null
      deviceName?: string | null
      deviceId?: string | null
    }
  ) {
    const userAgent = req.headers['user-agent'] ?? null

    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      ((req.socket?.remoteAddress as string) ?? null)

    let userId = body?.userId || xUserId || undefined

    if (!userId && body?.email) {
      const found = await this.usersService.findByEmail(body.email)

      if (found) {
        userId = found.id
      } else {
        const created = await this.usersService.create({
          email: body.email,
          displayName: body.displayName ?? undefined
        })

        userId = created.id
      }
    }

    if (!userId) {
      return { error: 'Missing user context' }
    }

    const deviceName = body?.deviceName ?? null
    const deviceId = body?.deviceId ?? null

    if (deviceId) {
      const existing = await this.sessionsService.findActiveByDevice(userId, deviceId)

      if (existing) {
        await this.sessionsService.touch(existing.id, {
          userAgent: typeof userAgent === 'string' ? userAgent : null,
          ip,
          deviceName
        })

        await this.sessionsService.ensureSingleActiveForDevice(userId, deviceId, existing.id)

        return { id: existing.id }
      }
    }

    const session = await this.sessionsService.create(userId, {
      userAgent: typeof userAgent === 'string' ? userAgent : null,
      ip,
      deviceName,
      deviceId
    })

    if (deviceId) {
      await this.sessionsService.ensureSingleActiveForDevice(userId, deviceId, session.id)
    }

    return { id: session.id }
  }

  @Post('revoke-others')
  async revokeOthers(@Req() req: RequestWithUser, @Body() body?: { exceptSessionId?: string | null }) {
    const userId = req.user?.userId

    if (!userId) {
      return { error: 'Unauthorized' }
    }

    const except = body?.exceptSessionId ?? null

    if (!except) {
      return { error: 'Missing current session id' }
    }

    const res = await this.sessionsService.revokeOthers(userId, except)

    return res
  }
}
