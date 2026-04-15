import 'reflect-metadata'

import { Logger, ValidationPipe } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'

import { AppModule } from './app.module'

async function bootstrap() {
  const logger = new Logger('Bootstrap')
  const app = await NestFactory.create(AppModule)

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidUnknownValues: true
    })
  )

  app.setGlobalPrefix('api/v1')

  const port = Number(process.env.PORT ?? 4000)

  // const host = process.env.HOST ?? '0.0.0.0'

  const config = new DocumentBuilder()
    .setTitle('API')
    .setVersion('1.0.0')
    .addApiKey({ type: 'apiKey', name: 'x-user-id', in: 'header' }, 'x-user-id')
    .addApiKey({ type: 'apiKey', name: 'x-user-roles', in: 'header' }, 'x-user-roles')
    .addApiKey({ type: 'apiKey', name: 'x-user-permissions', in: 'header' }, 'x-user-permissions')
    .build()

  const document = SwaggerModule.createDocument(app, config)

  SwaggerModule.setup('api/v1/docs', app, document)

  await app.listen(port)

  logger.log(`API listening on ${await app.getUrl()}`)
  logger.log(`Swagger docs on ${await app.getUrl()}/api/v1/docs`)
}

bootstrap()
