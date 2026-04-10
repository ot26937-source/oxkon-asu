import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, Not } from 'typeorm'
import type { Repository } from 'typeorm'

import { SessionEntity } from './session.entity'

@Injectable()
export class SessionsService {
  constructor(@InjectRepository(SessionEntity) private readonly sessionsRepo: Repository<SessionEntity>) {}

  async create(
    userId: string,
    meta?: { userAgent?: string | null; ip?: string | null; deviceName?: string | null; deviceId?: string | null }
  ) {
    const session = this.sessionsRepo.create({
      userId,
      userAgent: meta?.userAgent ?? null,
      ip: meta?.ip ?? null,
      deviceName: meta?.deviceName ?? null,
      deviceId: meta?.deviceId ?? null,
      revokedAt: null
    })

    return this.sessionsRepo.save(session)
  }

  async touch(sessionId: string, meta?: { userAgent?: string | null; ip?: string | null; deviceName?: string | null }) {
    const session = await this.sessionsRepo.findOne({ where: { id: sessionId } })

    if (!session || session.revokedAt) {
      throw new UnauthorizedException('Invalid session')
    }

    session.userAgent = meta?.userAgent ?? session.userAgent
    session.ip = meta?.ip ?? session.ip
    session.deviceName = meta?.deviceName ?? session.deviceName

    return this.sessionsRepo.save(session)
  }

  async findActiveByDevice(userId: string, deviceId: string) {
    const sessions = await this.sessionsRepo.find({ where: { userId, deviceId }, order: { createdAt: 'DESC' } })

    const active = sessions.find(s => !s.revokedAt) ?? null

    return active
  }

  async findByIdActive(sessionId: string) {
    const session = await this.sessionsRepo.findOne({ where: { id: sessionId } })

    if (!session || session.revokedAt) {
      throw new UnauthorizedException('Invalid session')
    }

    return session
  }

  listByUser(userId: string) {
    return this.sessionsRepo.find({ where: { userId }, order: { createdAt: 'DESC' } })
  }

  listActiveByUser(userId: string) {
    return this.sessionsRepo.find({
      where: { userId, revokedAt: IsNull() },
      order: { createdAt: 'DESC' }
    })
  }

  async ensureSingleActiveForDevice(userId: string, deviceId: string, keepSessionId: string) {
    await this.sessionsRepo.update(
      { userId, deviceId, revokedAt: IsNull(), id: Not(keepSessionId) },
      { revokedAt: new Date() }
    )
  }

  async revoke(sessionId: string, actorUserId: string) {
    const session = await this.sessionsRepo.findOne({ where: { id: sessionId } })

    if (!session) {
      throw new NotFoundException('Session not found')
    }

    if (session.userId !== actorUserId) {
      throw new UnauthorizedException('Not allowed')
    }

    session.revokedAt = new Date()

    return this.sessionsRepo.save(session)
  }

  async revokeOthers(userId: string, exceptSessionId: string) {
    const sessions = await this.sessionsRepo.find({ where: { userId } })

    for (const s of sessions) {
      if (s.id !== exceptSessionId && !s.revokedAt) {
        s.revokedAt = new Date()
        await this.sessionsRepo.save(s)
      }
    }

    return { revoked: sessions.filter(s => s.id !== exceptSessionId).map(s => s.id) }
  }
}
