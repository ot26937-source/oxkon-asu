import 'reflect-metadata'

import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'

// Роль должна быть выставлена до загрузки AppModule: по ней регистрируются процессоры очередей.
process.env.ROLE = 'worker'

async function bootstrap() {
  const logger = new Logger('Worker')
  const { AppModule } = await import('./app.module')

  const app = await NestFactory.createApplicationContext(AppModule)

  app.enableShutdownHooks()

  logger.log(`Worker started, concurrency ${process.env.WORKER_CONCURRENCY ?? 2}`)
}

bootstrap()
