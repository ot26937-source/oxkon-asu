import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { UnrecoverableError } from 'bullmq'

import { docRenderConfig } from '../../config/doc-render.config'

const TIMEOUT_MS = 60000

/** Верхняя граница текста, который забирается из документа за один разбор. */
export const MAX_DOCUMENT_CHARS = 200000

/**
 * Ниже этого числа символов на страницу текстовый слой PDF считается непригодным,
 * и документ уходит растеризацией в vision-ветку.
 *
 * Порог измерен на 119 настоящих PDF (сканы, договоры, спецификации, «Описание объекта»
 * из приёмки). Без пригодного слоя: 0 симв/стр (чистые сканы, в том числе паспорт БТИ
 * с ул. Менделеева, и «печатный» договор на 38 страниц), 8.8–21 (только колонцифры),
 * 59 (единственная строка штампа DocuSign на каждой странице). С настоящим текстом —
 * от 228 симв/стр и выше, типичные документы объекта дают 2000–4700. Разрыв 59→228
 * широкий, порог взят по его середине. Ошибка в сторону растеризации безопасна:
 * страницу разберёт vision-ветка, а ошибка в обратную сторону теряет документ молча.
 */
export const MIN_PDF_CHARS_PER_PAGE = 120

export interface ExtractedText {
  text: string
  chars: number
  truncated: boolean
  format: 'docx' | 'pdf' | 'txt'
  pages: number | null
  /** Плотность текстового слоя pdf; для docx и txt страниц нет — null. */
  charsPerPage: number | null
}

/**
 * Текст документов достаёт doc-render: python-docx там уже стоит ради рендера ТЗК,
 * pypdf — одна строка в requirements, а файл читается прямо из S3 — в память API
 * стомегабайтный PDF не попадает, приезжает только текст в пределах maxChars.
 */
@Injectable()
export class TextExtractorClient {
  constructor(@Inject(docRenderConfig.KEY) private readonly config: ConfigType<typeof docRenderConfig>) {}

  async extract(s3Key: string, fileName: string, maxChars = MAX_DOCUMENT_CHARS): Promise<ExtractedText> {
    const url = `${this.config.baseUrl.replace(/\/$/, '')}/extract-text`

    let response: Response

    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ s3Key, fileName, maxChars }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
    } catch (error) {
      throw new ServiceUnavailableException(`doc-render is unreachable at ${url}: ${(error as Error).message}`)
    }

    if (response.status === 422) {
      // Формат не разбирается или файл битый — ретраи ничего не изменят.
      throw new UnrecoverableError(`Text extraction rejected the document: ${(await response.text()).slice(0, 500)}`)
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `doc-render text extraction failed ${response.status}: ${(await response.text()).slice(0, 500)}`
      )
    }

    return (await response.json()) as ExtractedText
  }
}
