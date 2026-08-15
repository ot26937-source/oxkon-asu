import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Repository } from 'typeorm'

import { isPlainObject } from '../../common/json-merge-patch'
import { LlmClient, systemMessage, userMessage } from '../../common/llm/llm.client'
import { PromptRegistry } from '../../common/llm/prompt.registry'
import { DatasetService } from '../dataset/dataset.service'
import { DocRenderClient } from '../dataset/doc-render.client'
import type { NormDto } from '../dataset/dto/norm.dto'
import { ExtractionResultEntity } from '../ingest/entities/extraction-result.entity'
import { effectivePayload, upsertExtraction } from '../ingest/extraction.store'
import { LlmOutputRejectedError, requestValidatedJson } from '../ingest/llm-request'
import type { CriticFinding } from '../ingest/schemas/llm-output.schemas'
import { SCHEMA_VERSION, validateSectionDraft } from '../ingest/schemas/llm-output.schemas'
import { findUncoveredDefects } from './defect-coverage'
import { DRAFTING_STAGE, SECTION_FIELDS, SECTION_WRITER_PROMPT } from './drafting.constants'
import type { SectionField } from './drafting.constants'
import type { DraftItemDto, DraftReportDto } from './dto/draft-report.dto'
import type { GenerateDraftsDto } from './dto/generate-drafts.dto'
import { findForeignNormRefs } from './norm-refs'
import { buildSectionInput } from './section-input'
import type { SectionInput } from './section-input'

/** Данные, из которых написан текст: хранятся в записи черновика и переживают правку инженера. */
type DraftInputs = SectionInput['element']

/**
 * Черновики текстов разделов 5.x по проверенным данным конструкции.
 *
 * Черновик никогда не попадает в датасет сам: он ложится в extraction_results со статусом
 * pending_review и проходит то же ревью, что и остальные извлечения. В датасет его переносит
 * сборка (DatasetService.rebuild), которая берёт только accepted и edited.
 */
@Injectable()
export class DraftingService {
  constructor(
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    private readonly datasets: DatasetService,
    private readonly docRender: DocRenderClient,
    private readonly llm: LlmClient,
    private readonly prompts: PromptRegistry
  ) {}

  async generate(buildingId: string, dto: GenerateDraftsDto): Promise<DraftReportDto> {
    const dataset = await this.datasets.find(buildingId, dto.version)
    const constructions = (Array.isArray(dataset.data.constructions) ? dataset.data.constructions : [])
      .filter(isPlainObject)
      .filter(construction => typeof construction.key === 'string')
      .filter(construction => !dto.keys || dto.keys.includes(construction.key as string))

    if (constructions.length === 0) {
      throw new UnprocessableEntityException(
        `Dataset of building ${buildingId} version ${dataset.version} has no constructions to write about`
      )
    }

    const prompt = this.prompts.load(SECTION_WRITER_PROMPT.name, SECTION_WRITER_PROMPT.version)
    const norms = await this.docRender.norms()
    const decided = await this.decidedDrafts(buildingId)
    const items: DraftItemDto[] = []

    for (const construction of constructions) {
      for (const field of dto.fields ?? SECTION_FIELDS) {
        items.push(await this.draft(buildingId, dataset.data, construction, field, { prompt, norms, decided }))
      }
    }

    return { version: dataset.version, promptVersion: prompt.version, items }
  }

  private async draft(
    buildingId: string,
    data: Record<string, unknown>,
    construction: Record<string, unknown>,
    field: SectionField,
    context: {
      prompt: { text: string; version: string }
      norms: NormDto[]
      decided: Map<string, ExtractionResultEntity>
    }
  ): Promise<DraftItemDto> {
    const key = construction.key as string
    const subjectKey = `constructions.${key}.${field}`
    const built = buildSectionInput(data, construction, field, context.norms)
    const inputs = 'refusal' in built ? null : built.input.element
    const settled = context.decided.get(subjectKey)

    // Решение человека новым черновиком не перебивается — и не переоплачивается вызовом LLM.
    // Но только пока текст относится к тем же данным, по которым он написан.
    if (settled) {
      const change = inputChange(settled, inputs, 'refusal' in built ? built.refusal : null)

      return change ? this.markStale(settled, key, field, subjectKey, change) : { key, field, status: 'reviewed' }
    }

    if ('refusal' in built) {
      return { key, field, status: 'refused', reason: built.refusal }
    }

    const draft = await this.ask(context.prompt, built.input)

    if (!draft.text) {
      return { key, field, status: 'refused', reason: draft.refusal ?? 'модель не объяснила отказ' }
    }

    const foreign = findForeignNormRefs(
      draft.text,
      context.norms.map(norm => norm.designation)
    )
    const uncovered =
      field === 'recommendation' ? findUncoveredDefects(draft.text, built.input.element.defects ?? []) : []

    const saved = await upsertExtraction(this.extractions, {
      assetId: null,
      buildingId,
      type: 'section_draft',
      subjectKey,
      payload: { key, field, text: draft.text, inputs: built.input.element },
      confidence: null,
      schemaVersion: SCHEMA_VERSION,
      promptVersion: context.prompt.version,
      findings: [
        ...foreign.map(designation => foreignNormFinding(subjectKey, designation)),
        ...uncovered.map(defect => uncoveredDefectFinding(subjectKey, defect)),
        ...('sharedDropped' in built && built.sharedDropped ? [sharedRowFinding(subjectKey, built.sharedDropped)] : [])
      ]
    })

    return {
      key,
      field,
      status: 'drafted',
      extractionId: saved.id,
      ...(foreign.length > 0 ? { issues: foreign } : {}),
      ...(uncovered.length > 0 ? { uncovered } : {})
    }
  }

  /**
   * Черновик написан по данным, которых в датасете уже нет: дефекты дописаны или сняты, строка
   * паспорта исправлена. Текст остаётся нетронутым (и правка инженера тоже), но запись
   * возвращается на ревью с замечанием: из датасета устаревший текст уходит сам — сборка берёт
   * только accepted и edited, — а инженер видит, что именно изменилось.
   *
   * Машина не переписывает принятый текст в том же вызове, который сообщает о его устаревании:
   * следующий вызов /drafts перепишет черновик по новым данным, если инженер не правил его сам
   * (свою правку из reviewedPayload новый ответ модели не затирает никогда).
   */
  private async markStale(
    extraction: ExtractionResultEntity,
    key: string,
    field: SectionField,
    subjectKey: string,
    change: string
  ): Promise<DraftItemDto> {
    // Замечания к самому тексту (ссылка на чужой норматив, непокрытый дефект) остаются: текст
    // не изменился, и они по-прежнему его описывают. Прежнее замечание об устаревании заменяется
    // новым — данные могли разойтись ещё раз, и инженеру нужно расхождение с текущим датасетом.
    const kept = (extraction.findings ?? []).filter(finding => !isStaleFinding(finding))

    extraction.findings = [...kept, staleFinding(subjectKey, change)]
    extraction.reviewStatus = 'pending_review'

    const saved = await this.extractions.save(extraction)

    return { key, field, status: 'stale', extractionId: saved.id, reason: change }
  }

  private async ask(prompt: { text: string; version: string }, input: SectionInput) {
    try {
      const { data } = await requestValidatedJson(
        this.llm,
        [
          systemMessage(prompt.text),
          userMessage(`Напиши текст по данным конструкции.\n\n${JSON.stringify(input, null, 2)}`)
        ],
        { promptName: SECTION_WRITER_PROMPT.name, promptVersion: prompt.version, stage: DRAFTING_STAGE },
        validateSectionDraft
      )

      return data
    } catch (error) {
      if (error instanceof LlmOutputRejectedError) {
        throw new ServiceUnavailableException(error.message)
      }

      throw error
    }
  }

  /**
   * Черновики, по которым решение уже принято: их текст перезаписывать нельзя.
   * Правка инженера (reviewedPayload) держит запись под защитой и после возврата на ревью —
   * иначе следующий прогон стёр бы написанное человеком ответом модели.
   */
  private async decidedDrafts(buildingId: string): Promise<Map<string, ExtractionResultEntity>> {
    const rows = await this.extractions.find({ where: { buildingId, type: 'section_draft' } })

    return new Map(
      rows
        .filter(row => row.subjectKey && (row.reviewStatus !== 'pending_review' || row.reviewedPayload))
        .map(row => [row.subjectKey as string, row])
    )
  }
}

/** severity=error закрывает приём «в один клик»: такой черновик правят или отклоняют. */
function foreignNormFinding(subjectKey: string, designation: string): CriticFinding {
  return {
    path: subjectKey,
    issue: `ссылка на нормативный документ вне справочника: ${designation}`,
    severity: 'error'
  }
}

/**
 * Непокрытый дефект — замечание уровня warn: проверка сравнивает слова, а не смысл, и отличить
 * «работы не назначены» от «названы другими словами» она не может. Блокировать приём верного
 * текста подозрением нельзя, а показать инженеру, какой именно дефект остался без работ, — нужно.
 */
function uncoveredDefectFinding(subjectKey: string, defect: string): CriticFinding {
  return {
    path: subjectKey,
    issue: `в рекомендации не названы работы по дефекту: «${defect}»`,
    severity: 'warn',
    suggestion: 'Дополнить текст видом работ, устраняющих этот дефект, либо убедиться, что он покрыт общими работами.'
  }
}

/**
 * Общая строка паспорта отброшена, чтобы описание не пересказывало соседнюю конструкцию,
 * но раздел от этого неполон: инженер должен знать, о чём в тексте не сказано.
 */
function sharedRowFinding(subjectKey: string, rows: string[]): CriticFinding {
  return {
    path: subjectKey,
    issue: `в описании не использованы строки паспорта, общие с другими конструкциями: ${rows.join(', ')}`,
    severity: 'warn',
    suggestion: `Часть, относящуюся к этой конструкции, внести своей записью — тогда она попадёт в описание.`
  }
}

const STALE_ISSUE = 'Черновик написан по другим данным'

/**
 * Устаревание — механический факт (данные записи и данные датасета разошлись), поэтому
 * severity=error: принять такой текст «в один клик» нельзя, его правят, отклоняют или
 * перегенерируют — новый черновик заменяет замечания стадии целиком.
 */
function staleFinding(subjectKey: string, change: string): CriticFinding {
  return {
    path: subjectKey,
    issue: `${STALE_ISSUE}: ${change}. Текст относится к прежним данным и мог устареть.`,
    severity: 'error',
    suggestion: 'Перечитать текст: принять правкой (edit), отклонить (reject) или перегенерировать черновик.'
  }
}

function isStaleFinding(finding: Record<string, unknown>): boolean {
  return typeof finding.issue === 'string' && finding.issue.startsWith(STALE_ISSUE)
}

/**
 * Чем данные черновика отличаются от текущих; null — данные те же и пересматривать нечего.
 * Сравниваются ровно те значения, которые уходили в модель: они лежат в самой записи, поэтому
 * проверка не зависит ни от номера версии датасета (он растёт при каждой пересборке), ни от
 * того, какие ещё поля этой версии изменились.
 */
function inputChange(
  extraction: ExtractionResultEntity,
  inputs: DraftInputs | null,
  refusal: string | null
): string | null {
  const stored = effectivePayload(extraction).inputs

  if (!isPlainObject(stored)) {
    // Черновик записан до появления проверки: доказать, что он о текущих данных, нечем.
    return 'исходные данные черновика не записаны'
  }

  if (!inputs) {
    return `данных, по которым он написан, больше нет (${refusal ?? 'источник исчез'})`
  }

  const before = inputLines(stored)
  const after = inputLines(inputs)
  const removed = before.filter(line => !after.includes(line))
  const added = after.filter(line => !before.includes(line))

  if (removed.length === 0 && added.length === 0) {
    return null
  }

  return [
    ...added.map(line => `добавлено «${line}»`),
    ...removed.map(line => `больше нет «${line}»`)
  ].join('; ')
}

/**
 * Данные черновика построчно: дефект — строкой, запись паспорта — «заголовок: значение».
 * Записанные данные читаются как чужие: payload черновика инженер может править на ревью.
 */
function inputLines(inputs: DraftInputs | Record<string, unknown>): string[] {
  const defects = Array.isArray(inputs.defects) ? inputs.defects : []
  const facts = Array.isArray(inputs.facts) ? inputs.facts : []

  return [
    ...defects.map(defect => String(defect)),
    ...facts.filter(isPlainObject).map(fact => `${String(fact.label)}: ${String(fact.value)}`)
  ]
}
