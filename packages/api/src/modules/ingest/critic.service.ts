import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { LlmClient, systemMessage, userMessage } from '../../common/llm/llm.client'
import { PromptRegistry } from '../../common/llm/prompt.registry'
import { ObjectDatasetEntity } from '../dataset/entities/object-dataset.entity'
import type { Provenance } from '../dataset/provenance'
import type { CriticReportDto } from './dto/critic-report.dto'
import { ExtractionResultEntity } from './entities/extraction-result.entity'
import { CRITIC_PROMPT, CRITIC_STAGE } from './ingest.constants'
import { LlmOutputRejectedError, requestValidatedJson } from './llm-request'
import { validateCriticReport } from './schemas/llm-output.schemas'
import type { CriticFinding } from './schemas/llm-output.schemas'

/** Метка источника: критик переписывает только свои замечания, чужие остаются на записи. */
export const CRITIC_SOURCE = 'dataset-critic'

/**
 * Самопроверка собранного датасета. Найденные противоречия раскладываются по извлечениям
 * через provenance — там их видит ревью, и там же severity=error уже блокирует accept
 * (вторая механика блокировки не заводится).
 */
@Injectable()
export class CriticService {
  constructor(
    @InjectRepository(ObjectDatasetEntity) private readonly datasets: Repository<ObjectDatasetEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly llm: LlmClient,
    private readonly prompts: PromptRegistry
  ) {}

  async run(buildingId: string, version?: number): Promise<CriticReportDto> {
    const dataset =
      version === undefined
        ? await this.datasets.findOne({ where: { buildingId }, order: { version: 'DESC' } })
        : await this.datasets.findOne({ where: { buildingId, version } })

    if (!dataset) {
      throw new NotFoundException(
        `Dataset of building ${buildingId}${version === undefined ? '' : ` version ${version}`} not found`
      )
    }

    const prompt = this.prompts.load(CRITIC_PROMPT.name, CRITIC_PROMPT.version)

    const { data } = await this.ask(prompt.text, dataset.data)
    const attached = await this.attach(dataset, data.findings)

    return { version: dataset.version, promptVersion: prompt.version, findings: data.findings, attached }
  }

  private async ask(system: string, dataset: Record<string, unknown>) {
    try {
      return await requestValidatedJson(
        this.llm,
        [systemMessage(system), userMessage(`Проверь датасет объекта.\n\n${JSON.stringify(dataset, null, 2)}`)],
        { promptName: CRITIC_PROMPT.name, promptVersion: CRITIC_PROMPT.version, stage: CRITIC_STAGE },
        validateCriticReport
      )
    } catch (error) {
      if (error instanceof LlmOutputRejectedError) {
        throw new ServiceUnavailableException(error.message)
      }

      throw error
    }
  }

  /** Замечание достаётся тому извлечению, из которого пришло значение по этому пути. */
  private async attach(dataset: ObjectDatasetEntity, findings: CriticFinding[]): Promise<number> {
    const byExtraction = new Map<string, CriticFinding[]>()

    for (const finding of findings) {
      const extractionId = resolveExtractionId(dataset.provenance ?? {}, finding.path)

      if (extractionId) {
        byExtraction.set(extractionId, [...(byExtraction.get(extractionId) ?? []), finding])
      }
    }

    if (byExtraction.size === 0) {
      return 0
    }

    const rows = await this.extractions.find({ where: { id: In([...byExtraction.keys()]) } })

    for (const row of rows) {
      const kept = (row.findings ?? []).filter(finding => finding.source !== CRITIC_SOURCE)

      row.findings = [...kept, ...(byExtraction.get(row.id) ?? []).map(finding => ({ ...finding, source: CRITIC_SOURCE }))]
    }

    await this.extractions.save(rows)

    return rows.length
  }
}

function isInside(path: string, ancestor: string): boolean {
  return path.startsWith(`${ancestor}.`) || path.startsWith(`${ancestor}[`)
}

/**
 * Путь замечания редко совпадает с путём provenance дословно: критик указывает на поле,
 * которого в датасете ещё нет (constructions[0].category), а происхождение записано у соседей
 * по той же конструкции. Поднимаемся по пути от точного значения к его владельцу и берём
 * первое извлечение, которое нашлось в поддереве. Ручные значения адресата не дают —
 * замечание к ним возвращается в отчёте без записи.
 */
function resolveExtractionId(provenance: Provenance, path: string): string | null {
  const keys = Object.keys(provenance)
  const segments = path.split('.')

  for (let depth = segments.length; depth > 0; depth -= 1) {
    const prefix = segments.slice(0, depth).join('.')
    const candidates = [
      ...(keys.includes(prefix) ? [prefix] : []),
      ...keys.filter(key => isInside(key, prefix)).sort((left, right) => left.length - right.length)
    ]

    for (const key of candidates) {
      const entry = provenance[key]

      if (entry.method === 'llm' && entry.extractionId) {
        return entry.extractionId
      }
    }
  }

  return null
}
