import { registerAs } from '@nestjs/config'

export interface RedisOptions {
  host: string
  port: number
}

export const redisConfig = registerAs(
  'redis',
  (): RedisOptions => ({
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? 6379)
  })
)
