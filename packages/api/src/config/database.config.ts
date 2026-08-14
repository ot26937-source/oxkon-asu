import { join } from 'node:path'

import { registerAs } from '@nestjs/config'
import type { DataSourceOptions } from 'typeorm'

export const databaseConfig = registerAs('database', (): DataSourceOptions => {
  const root = join(__dirname, '..')

  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
    database: process.env.DB_NAME ?? 'vuexy_api',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    entities: [join(root, 'modules/**/*.entity.{ts,js}')],
    migrations: [join(root, 'migrations/*.{ts,js}')],
    synchronize: false,
    logging: process.env.DB_LOGGING === 'true'
  }
})
