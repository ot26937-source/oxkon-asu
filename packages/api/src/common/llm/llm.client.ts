import { Inject, Injectable, Logger } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { v7 as uuidv7 } from 'uuid'

import { llmConfig } from '../../config/llm.config'
import { StorageService } from '../storage/storage.service'

export type LlmContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | LlmContentPart[]
}

export interface LlmImage {
  base64: string
  mime: string
}

/** Пишется в лог вызова в MinIO — по нему потом разбирают качество промптов. */
export interface LlmCallMeta {
  promptName: string
  promptVersion: string
  stage: string
  assetId?: string
}

export interface LlmChatResult {
  content: string
  logS3Key: string | null
}

export interface LlmJsonResult extends LlmChatResult {
  data: unknown
}

/** Модель вернула не-JSON: обрабатывается повтором с фидбеком, а не сетевым ретраем. */
export class LlmJsonError extends Error {}

const NETWORK_RETRIES = 3
const RETRY_BASE_DELAY_MS = 500

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function systemMessage(text: string): LlmMessage {
  return { role: 'system', content: text }
}

/** Мультимодальное сообщение: текст + картинки как data:base64 в image_url (OpenAI-совместимый формат). */
export function userMessage(text: string, images: LlmImage[] = []): LlmMessage {
  if (images.length === 0) {
    return { role: 'user', content: text }
  }

  return {
    role: 'user',
    content: [
      { type: 'text', text },
      ...images.map(
        (image): LlmContentPart => ({
          type: 'image_url',
          image_url: { url: `data:${image.mime};base64,${image.base64}` }
        })
      )
    ]
  }
}

/**
 * Qwen через OpenAI-совместимый сервер отдаёт JSON в markdown-блоке даже при
 * response_format: json_object — снимаем обёртку до разбора (проверено на живой модели).
 */
const MARKDOWN_FENCE = /^\s*```(?:json)?\s*\n([\s\S]*?)\n?\s*```\s*$/i

export function parseJsonContent(content: string): unknown {
  const payload = MARKDOWN_FENCE.exec(content)?.[1] ?? content

  try {
    return JSON.parse(payload)
  } catch (error) {
    throw new LlmJsonError(`Response is not valid JSON: ${(error as Error).message}`)
  }
}

/** Единственное место сетевого вызова LLM. Мокается в тестах целиком. */
@Injectable()
export class LlmClient {
  private readonly logger = new Logger(LlmClient.name)

  constructor(
    @Inject(llmConfig.KEY) private readonly config: ConfigType<typeof llmConfig>,
    private readonly storage: StorageService
  ) {}

  /** Низкий уровень: произвольный диалог (нужен для повтора с сообщением об ошибке валидации). */
  async chat(messages: LlmMessage[], meta: LlmCallMeta): Promise<LlmChatResult> {
    const body = {
      model: this.config.model,
      messages,
      temperature: 0,
      response_format: { type: 'json_object' }
    }

    const startedAt = Date.now()

    try {
      const payload = await this.request(body)
      const content = payload?.choices?.[0]?.message?.content

      if (typeof content !== 'string') {
        throw new Error('LLM response has no choices[0].message.content')
      }

      return { content, logS3Key: await this.writeLog(meta, body, payload, Date.now() - startedAt, null) }
    } catch (error) {
      // Ключ лога едет вместе с ошибкой: иначе по упавшей джобе не дойти до самого интересного лога.
      const logS3Key = await this.writeLog(meta, body, null, Date.now() - startedAt, (error as Error).message)

      throw Object.assign(error as Error, { logS3Key })
    }
  }

  /** Текстовый запрос: system + user, ответ разобран как JSON. */
  async completeText(input: { system: string; user: string; meta: LlmCallMeta }): Promise<LlmJsonResult> {
    return this.completeVision({ ...input, images: [] })
  }

  /** Мультимодальный запрос: system + user с картинками, ответ разобран как JSON. */
  async completeVision(input: {
    system: string
    user: string
    images: LlmImage[]
    meta: LlmCallMeta
  }): Promise<LlmJsonResult> {
    const result = await this.chat([systemMessage(input.system), userMessage(input.user, input.images)], input.meta)

    return { ...result, data: parseJsonContent(result.content) }
  }

  private async request(body: unknown): Promise<any> {
    let lastError: Error | undefined

    for (let attempt = 1; attempt <= NETWORK_RETRIES; attempt += 1) {
      try {
        const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {})
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.config.timeoutMs)
        })

        if (response.status >= 500) {
          throw new Error(`LLM server error ${response.status}: ${(await response.text()).slice(0, 500)}`)
        }

        if (!response.ok) {
          // 4xx — ошибка запроса, повторять бессмысленно.
          throw Object.assign(new Error(`LLM request rejected ${response.status}: ${(await response.text()).slice(0, 500)}`), {
            noRetry: true
          })
        }

        return await response.json()
      } catch (error) {
        lastError = error as Error

        if ((error as { noRetry?: boolean }).noRetry || attempt === NETWORK_RETRIES) {
          throw lastError
        }

        this.logger.warn(`LLM call failed (attempt ${attempt}/${NETWORK_RETRIES}): ${lastError.message}`)
        await sleep(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1))
      }
    }

    throw lastError as Error
  }

  /** Аудит промптов: сырой запрос и ответ в MinIO. Падение логирования не должно ронять джобу. */
  private async writeLog(
    meta: LlmCallMeta,
    request: unknown,
    response: unknown,
    durationMs: number,
    error: string | null
  ): Promise<string | null> {
    const key = `llm-logs/${new Date().toISOString().slice(0, 10)}/${meta.stage}/${uuidv7()}.json`

    const payload = JSON.stringify(
      { meta, model: this.config.model, durationMs, error, request: redactImages(request), response },
      null,
      2
    )

    try {
      await this.storage.put(key, Buffer.from(payload, 'utf8'), 'application/json')

      return key
    } catch (storageError) {
      this.logger.warn(`Failed to store LLM log ${key}: ${(storageError as Error).message}`)

      return null
    }
  }
}

/** Картинки в логе заменяются меткой: сами байты уже лежат в MinIO как ассет. */
function redactImages(request: unknown): unknown {
  const body = request as { messages?: LlmMessage[] }

  if (!body?.messages) {
    return request
  }

  return {
    ...body,
    messages: body.messages.map(message => {
      if (typeof message.content === 'string') {
        return message
      }

      return {
        ...message,
        content: message.content.map(part =>
          part.type === 'image_url'
            ? { type: 'image_url', image_url: { url: `<image ${part.image_url.url.length} chars redacted>` } }
            : part
        )
      }
    })
  }
}
