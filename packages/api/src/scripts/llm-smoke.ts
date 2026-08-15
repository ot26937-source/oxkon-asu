import 'reflect-metadata'

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { config as loadEnv } from 'dotenv'
import sharp from 'sharp'

import { LlmClient } from '../common/llm/llm.client'
import { LlmModule } from '../common/llm/llm.module'
import { PromptRegistry } from '../common/llm/prompt.registry'
import { ELEMENT_KEYS, STAGE_PROMPT } from '../modules/ingest/ingest.constants'
import { validateMediaClassification, validateOutput } from '../modules/ingest/schemas/llm-output.schemas'

const ENV_FILES = [join(__dirname, '../../../../.env.local'), join(__dirname, '../../../../.env'), '.env']

// Переменные нужны до создания контекста — проверка наличия идёт раньше ConfigModule.
for (const path of ENV_FILES) {
  loadEnv({ path })
}

/**
 * Живая проверка связки с сервером LLM: один реальный мультимодальный вызов.
 *   pnpm llm:smoke [путь-к-картинке]
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: ENV_FILES }), LlmModule]
})
class LlmSmokeModule {}

async function testImage(): Promise<Buffer> {
  const path = process.argv[2]

  if (path) {
    return readFile(path)
  }

  console.log('Картинка не передана аргументом — используется синтетическая заглушка 640x480.')

  return sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 120, g: 120, b: 115 } } })
    .jpeg()
    .toBuffer()
}

async function main() {
  const missing = ['LLM_BASE_URL', 'LLM_MODEL'].filter(name => !process.env[name])

  if (missing.length > 0) {
    console.error(
      [
        `Не заданы переменные окружения: ${missing.join(', ')}.`,
        'Задайте их в .env.local (секреты) или в командной строке, например:',
        '  LLM_BASE_URL=http://127.0.0.1:8000/v1 LLM_MODEL=Qwen3.6-35B-A3B-GGUF pnpm llm:smoke ./photo.jpg'
      ].join('\n')
    )
    process.exit(1)
  }

  console.log(`LLM_BASE_URL=${process.env.LLM_BASE_URL}, LLM_MODEL=${process.env.LLM_MODEL}`)

  const app = await NestFactory.createApplicationContext(LlmSmokeModule, { logger: ['error', 'warn'] })

  try {
    const prompt = app.get(PromptRegistry).load(STAGE_PROMPT.classify.name, STAGE_PROMPT.classify.version)
    const image = await testImage()

    const startedAt = Date.now()

    const result = await app.get(LlmClient).completeVision({
      system: prompt.text,
      user: `Классифицируй изображение.\n\nСлужебные данные:\n${JSON.stringify(
        { file_name: 'smoke.jpg', folder_path: null, element_keys: ELEMENT_KEYS },
        null,
        2
      )}`,
      images: [{ base64: image.toString('base64'), mime: 'image/jpeg' }],
      meta: { promptName: prompt.name, promptVersion: prompt.version, stage: 'smoke' }
    })

    console.log(`\nОтвет за ${Date.now() - startedAt} мс:`)
    console.log(JSON.stringify(result.data, null, 2))
    console.log(`\nЛог вызова в MinIO: ${result.logS3Key ?? 'не сохранён (см. предупреждения выше)'}`)

    try {
      validateOutput(validateMediaClassification, result.data)
      console.log('JSON Schema media-classifier: OK')
    } catch (error) {
      console.error(`JSON Schema media-classifier: НЕ ПРОШЁЛ — ${(error as Error).message}`)
    }
  } finally {
    await app.close()
  }
}

main().catch(error => {
  console.error(`Смоук провален: ${(error as Error).message}`)
  process.exit(1)
})
