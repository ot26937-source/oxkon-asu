import 'reflect-metadata'

import { join } from 'node:path'

import { config as loadEnv } from 'dotenv'
import { DataSource } from 'typeorm'

import { databaseConfig } from './config/database.config'

loadEnv({ path: join(__dirname, '../../../.env') })

export default new DataSource(databaseConfig())
