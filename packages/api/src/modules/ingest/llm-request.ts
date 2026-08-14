import type { ValidateFunction } from 'ajv'

import { LlmJsonError, parseJsonContent } from '../../common/llm/llm.client'
import type { LlmCallMeta, LlmClient, LlmMessage } from '../../common/llm/llm.client'
import { SchemaValidationError, validateOutput } from './schemas/llm-output.schemas'

/** Модель дважды не смогла выдать валидный JSON — джоба сразу в FAILED, без сетевых ретраев. */
export class LlmOutputRejectedError extends Error {
  constructor(
    message: string,
    readonly logS3Key: string | null
  ) {
    super(message)
  }
}

const MAX_TRIES = 2

/**
 * Запрос к LLM с валидацией ответа по JSON Schema.
 * Невалидный ответ → один повтор с текстом ошибки в диалоге → LlmOutputRejectedError.
 */
export async function requestValidatedJson<T>(
  llm: LlmClient,
  messages: LlmMessage[],
  meta: LlmCallMeta,
  validate: ValidateFunction<T>
): Promise<{ data: T; logS3Key: string | null }> {
  const dialog = [...messages]
  let logS3Key: string | null = null

  for (let attempt = 1; attempt <= MAX_TRIES; attempt += 1) {
    const result = await llm.chat(dialog, meta)

    logS3Key = result.logS3Key ?? logS3Key

    try {
      return { data: validateOutput(validate, parseJsonContent(result.content)), logS3Key }
    } catch (error) {
      if (!(error instanceof LlmJsonError || error instanceof SchemaValidationError)) {
        throw error
      }

      if (attempt === MAX_TRIES) {
        throw new LlmOutputRejectedError(`LLM output rejected: ${(error as Error).message}`, logS3Key)
      }

      dialog.push(
        { role: 'assistant', content: result.content },
        {
          role: 'user',
          content: `Ответ отклонён валидатором: ${(error as Error).message}. Верни только исправленный JSON-объект строго по описанной схеме, без пояснений и без markdown.`
        }
      )
    }
  }

  throw new LlmOutputRejectedError('LLM output rejected', logS3Key)
}
