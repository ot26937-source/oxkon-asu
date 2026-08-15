import { registerAs } from '@nestjs/config'

export interface DocRenderOptions {
  /** Базовый URL сервиса рендера, например http://127.0.0.1:8080 */
  baseUrl: string
}

export const docRenderConfig = registerAs(
  'docRender',
  (): DocRenderOptions => ({
    baseUrl: process.env.DOC_RENDER_URL ?? 'http://127.0.0.1:8080'
  })
)
