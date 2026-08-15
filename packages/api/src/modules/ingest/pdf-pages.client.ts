import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'

import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { UnrecoverableError } from 'bullmq'

import { docRenderConfig } from '../../config/doc-render.config'

const TIMEOUT_MS = 300000

/**
 * Длинная сторона страницы при растеризации. Совпадает с рабочей копией изображения
 * (WORK_MAX_PX в media.service): в LLM уходит именно она, поэтому рендер крупнее
 * ужался бы при первом же resize, а мельче — потерял бы рукописные записи паспорта.
 * На странице A4 это 137 dpi, на странице паспорта БТИ (меньше формат) — заметно больше.
 */
export const PAGE_MAX_SIDE_PX = 1600

/**
 * Растеризация PDF в doc-render: сканированный паспорт на десятки мегабайт читается
 * из S3 там же, где и текст, и не проходит через память API. Страницы приезжают одним
 * zip-архивом и пишутся сразу на диск — в памяти не оказывается ни файл, ни картинки.
 */
@Injectable()
export class PdfPagesClient {
  constructor(@Inject(docRenderConfig.KEY) private readonly config: ConfigType<typeof docRenderConfig>) {}

  async download(s3Key: string, fileName: string, destPath: string, maxSide = PAGE_MAX_SIDE_PX): Promise<void> {
    const url = `${this.config.baseUrl.replace(/\/$/, '')}/rasterize-pdf`

    let response: Response

    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ s3Key, fileName, maxSide }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
    } catch (error) {
      throw new ServiceUnavailableException(`doc-render is unreachable at ${url}: ${(error as Error).message}`)
    }

    if (response.status === 422) {
      // Не PDF или битый файл — ретраи ничего не изменят.
      throw new UnrecoverableError(`PDF rasterization rejected the document: ${(await response.text()).slice(0, 500)}`)
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `doc-render rasterization failed ${response.status}: ${(await response.text()).slice(0, 500)}`
      )
    }

    if (!response.body) {
      throw new ServiceUnavailableException(`doc-render returned an empty rasterization response for ${s3Key}`)
    }

    await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(destPath))
  }
}
