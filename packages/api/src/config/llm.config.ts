import { registerAs } from '@nestjs/config'

export interface LlmOptions {
  /** Базовый URL OpenAI-совместимого сервера, например http://127.0.0.1:8000/v1 */
  baseUrl: string
  apiKey: string
  model: string
  timeoutMs: number
}

export const llmConfig = registerAs(
  'llm',
  (): LlmOptions => ({
    baseUrl: process.env.LLM_BASE_URL ?? 'http://127.0.0.1:8000/v1',
    apiKey: process.env.LLM_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'Qwen3.6-36b-a3b',
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 120000)
  })
)
