import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'

import { docRenderConfig } from '../../config/doc-render.config'
import type { NormDto } from './dto/norm.dto'
import type { ValidationReportDto } from './dto/validation-report.dto'

const TIMEOUT_MS = 30000

/**
 * Схема датасета живёт в doc-render и нигде не дублируется: валидация — это сетевой
 * вызов POST /validate, а не вторая копия схемы в Node, которая разъедется с первой.
 * По той же причине справочник НД читается запросом, а не переписывается в TypeScript.
 */
@Injectable()
export class DocRenderClient {
  constructor(@Inject(docRenderConfig.KEY) private readonly config: ConfigType<typeof docRenderConfig>) {}

  async validate(dataset: unknown): Promise<ValidationReportDto> {
    return this.call<ValidationReportDto>('/validate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dataset })
    })
  }

  async norms(): Promise<NormDto[]> {
    return this.call<NormDto[]>('/norms', { method: 'GET' })
  }

  private async call<T>(path: string, init: RequestInit): Promise<T> {
    const url = `${this.config.baseUrl.replace(/\/$/, '')}${path}`

    let response: Response

    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch (error) {
      throw new ServiceUnavailableException(`doc-render is unreachable at ${url}: ${(error as Error).message}`)
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `doc-render request ${path} failed ${response.status}: ${(await response.text()).slice(0, 500)}`
      )
    }

    return (await response.json()) as T
  }
}
