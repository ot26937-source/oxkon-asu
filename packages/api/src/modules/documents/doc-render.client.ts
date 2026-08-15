import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'

import { docRenderConfig } from '../../config/doc-render.config'
import type { ArtifactType } from './entities/document-artifact.entity'
import type { DocumentMode } from './entities/document-job.entity'

/** Сборка 200+ страниц с пережатием фотографий идёт минутами. */
const TIMEOUT_MS = 300000

export interface RenderRequest {
  renderKey: string
  /** Пусто — doc-render берёт шаблон, вшитый в образ. */
  template?: { s3Bundle: string }
  dataset: { s3Key: string }
  photos?: { id: number; s3Key: string }[]
  options: { mode: DocumentMode } & Record<string, unknown>
}

export interface RenderArtifact {
  type: ArtifactType
  s3Key: string
  sha256: string
  bytes: number
}

/** Идентичность шаблона, которым doc-render фактически собрал документ. */
export interface RenderTemplateInfo {
  sha256: string
}

export interface RenderResponse {
  artifacts: RenderArtifact[]
  /** Ответы старых сборок doc-render и их манифесты идентичности не содержат. */
  template?: RenderTemplateInfo | null
  warnings: string[]
  cached: boolean
}

/**
 * Детерминированный отказ doc-render: датасет неполон, шаблон не читается,
 * в чистовике дыры вместо фото. Повторять такой запрос бессмысленно.
 */
export class RenderRejectedError extends Error {}

@Injectable()
export class DocumentRenderClient {
  constructor(@Inject(docRenderConfig.KEY) private readonly config: ConfigType<typeof docRenderConfig>) {}

  async render(request: RenderRequest): Promise<RenderResponse> {
    const url = `${this.config.baseUrl.replace(/\/$/, '')}/render`

    let response: Response

    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
    } catch (error) {
      throw new ServiceUnavailableException(`doc-render is unreachable at ${url}: ${(error as Error).message}`)
    }

    const body = await response.text()

    // 4xx и 501 (PDF-экспорт не поддержан) детерминированы: ретраить нечего. 5xx может быть временным.
    if (!response.ok && (response.status < 500 || response.status === 501)) {
      throw new RenderRejectedError(`doc-render rejected the render ${response.status}: ${body.slice(0, 2000)}`)
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(`doc-render render failed ${response.status}: ${body.slice(0, 500)}`)
    }

    return JSON.parse(body) as RenderResponse
  }
}
