import { isPlainObject } from '../../common/json-merge-patch'
import { SECTION_FIELDS } from '../drafting/drafting.constants'
import type { ExtractionResultEntity } from '../ingest/entities/extraction-result.entity'
import { effectivePayload } from '../ingest/extraction.store'
import { ELEMENT_KEYS } from '../ingest/ingest.constants'
import type { CriticFinding } from '../ingest/schemas/llm-output.schemas'
import type { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { setAtPath } from './data-path'
import {
  CONSTRUCTION_BY_ELEMENT,
  DATASET_CAUSE_BY_HYPOTHESIS,
  SYSTEM_ELEMENT_KEY,
  isHumanOnlyPath
} from './dataset.constants'
import type { Provenance, ProvenanceEntry } from './provenance'

export interface AssembledDataset {
  data: Record<string, unknown>
  provenance: Provenance
  /** Пути, по которым источники дали разные значения: в data их нет, они уходят инженеру замечанием. */
  conflicts: FactConflict[]
}

/** Расхождение между файлами: один путь датасета, разные прочтения — со своей цитатой и источником. */
export interface FactConflict {
  path: string
  variants: Array<{ value: unknown; quote: string | null; source: string; extractionId: string }>
}

/** В фотоприложение (Прил. В) идут только снимки объекта, а не сканы и скриншоты чертежей. */
const PHOTO_CLASSES = ['defect_photo', 'general_view']

/**
 * Слой LLM: датасет, собранный из проверенных инженером извлечений.
 * Ручные значения сюда не попадают — их накладывает поверх DatasetService,
 * иначе пересборка затирала бы правки человека.
 */
export function assembleDataset(
  extractions: ExtractionResultEntity[],
  assets: MediaAssetEntity[]
): AssembledDataset {
  const data: Record<string, unknown> = {}
  const provenance: Provenance = {}
  const conflicts: FactConflict[] = []

  for (const [path, candidates] of collectFacts(extractions)) {
    const variants = distinctValues(candidates)

    // Расхождение между файлами: значение не переносится в датасет вовсе — то же правило,
    // что и для противоречия внутри одного документа (mergeChunkResults). Правдоподобное
    // значение без следа сомнения в юридически значимом документе дороже пропуска.
    if (variants.length > 1) {
      conflicts.push({
        path,
        variants: variants.map(candidate => ({
          value: candidate.value,
          quote: candidate.quote,
          source: sourceName(assets, candidate.extraction),
          extractionId: candidate.extraction.id
        }))
      })

      continue
    }

    // Источники согласны: происхождение записывается по последнему прочтению пути.
    const chosen = candidates[candidates.length - 1]

    setAtPath(data, path, chosen.value)
    provenance[path] = llmSource(chosen.extraction, chosen.confidence, chosen.quote)
  }

  const classifications = byAsset(extractions, 'media_classification')
  const defects = byAsset(extractions, 'defect_extraction')

  const photos: Record<string, unknown>[] = []
  const photoIdsByElement = new Map<string, number[]>()

  for (const asset of assets) {
    const classification = classifications.get(asset.id)
    const defect = defects.get(asset.id)
    const origin = defect ?? classification

    if (!origin) {
      continue
    }

    const mediaType = classification ? stringOrNull(effectivePayload(classification).type) : 'defect_photo'

    if (mediaType && !PHOTO_CLASSES.includes(mediaType)) {
      continue
    }

    const elementKey = elementKeyOf(defect, classification)
    const construction = elementKey ? CONSTRUCTION_BY_ELEMENT[elementKey] : null
    const photo: Record<string, unknown> = {
      id: photos.length + 1,
      asset_id: asset.id,
      caption: photoCaption(asset, defect, classification),
      ...(construction ? { element_key: construction.key } : {})
    }

    photos.push(photo)

    const base = `photos[${photos.length - 1}]`
    const source = llmSource(origin, origin.confidence)

    for (const key of Object.keys(photo)) {
      provenance[`${base}.${key}`] = source
    }

    if (elementKey) {
      photoIdsByElement.set(elementKey, [...(photoIdsByElement.get(elementKey) ?? []), photo.id as number])
    }
  }

  const groups = groupDefects(assets, defects)
  const constructions: Record<string, unknown>[] = []

  // Порядок конструкций — по словарю элементов: пересборка того же набора данных даёт тот же датасет.
  for (const elementKey of ELEMENT_KEYS) {
    const element = CONSTRUCTION_BY_ELEMENT[elementKey]
    const group = groups.get(elementKey)

    if (!element || !group) {
      continue
    }

    const photoIds = photoIdsByElement.get(elementKey) ?? []
    const construction: Record<string, unknown> = {
      key: element.key,
      title: element.title,
      load_bearing: element.loadBearing,
      defects: group.defects.map(defect => defect.value),
      ...(photoIds.length > 0 ? { photo_ids: photoIds } : {})
    }

    constructions.push(construction)

    // Ни category, ни description, ни recommendation здесь нет: вердикты ставит человек,
    // тексты приходят с ревью (этап 5). Валидация doc-render покажет их как missing.
    const base = `constructions[${constructions.length - 1}]`

    for (const key of Object.keys(construction)) {
      if (key !== 'defects') {
        provenance[`${base}.${key}`] = group.source
      }
    }

    group.defects.forEach((defect, index) => {
      provenance[`${base}.defects[${index}]`] = defect.source
    })
  }

  applySectionDrafts(extractions, constructions, provenance)

  const systems = buildSystems(
    groups.get(SYSTEM_ELEMENT_KEY),
    photoIdsByElement.get(SYSTEM_ELEMENT_KEY) ?? [],
    provenance
  )

  if (photos.length > 0) {
    setAtPath(data, 'photos', photos)
  }

  if (constructions.length > 0) {
    setAtPath(data, 'constructions', constructions)
  }

  if (systems.length > 0) {
    setAtPath(data, 'systems', systems)
  }

  return { data, provenance, conflicts }
}

/**
 * Инженерные системы (§3.2). Конвейер знает о них один ключ — engineering_systems: какая
 * именно система на кадре (отопление, электрика, вентиляция), по фотографии дефекта не
 * определяется, а угадать её кодом значило бы вписать в юридически значимый документ
 * правдоподобную выдумку. Поэтому дефекты собираются в одну запись без type: его — как
 * категорию, описание и рекомендации — ставит человек, а валидация doc-render покажет
 * незаполненное как missing. Раньше эти дефекты не попадали в датасет вообще: видео обхода
 * помещений состоит из них почти целиком, и датасет оставался пустым.
 */
function buildSystems(
  group: DefectGroup | undefined,
  photoIds: number[],
  provenance: Provenance
): Record<string, unknown>[] {
  if (!group) {
    return []
  }

  const system: Record<string, unknown> = {
    defects: group.defects.map(defect => defect.value),
    ...(photoIds.length > 0 ? { photo_ids: photoIds } : {})
  }

  if (photoIds.length > 0) {
    provenance['systems[0].photo_ids'] = group.source
  }

  group.defects.forEach((defect, index) => {
    provenance[`systems[0].defects[${index}]`] = defect.source
  })

  return [system]
}

interface FactCandidate {
  value: unknown
  confidence: number | null
  quote: string | null
  extraction: ExtractionResultEntity
}

/**
 * Значения плоских путей датасета из всех разобранных файлов: passport-extractor и
 * text-structurer отдают {путь: {value, confidence, page, quote}} — путь сразу датасетный.
 * Прочтения сначала собираются все, и только потом ложатся в датасет: страница паспорта и
 * описание здания из соседнего файла часто говорят об одном и том же, и молча выиграть
 * у соседа ни одно из них не должно.
 */
function collectFacts(extractions: ExtractionResultEntity[]): Map<string, FactCandidate[]> {
  const facts = new Map<string, FactCandidate[]>()

  for (const extraction of extractions) {
    if (extraction.type !== 'passport_extraction') {
      continue
    }

    for (const [path, field] of Object.entries(effectivePayload(extraction))) {
      if (!isPlainObject(field) || field.value === undefined || isHumanOnlyPath(path)) {
        continue
      }

      facts.set(path, [
        ...(facts.get(path) ?? []),
        {
          value: field.value,
          confidence: numberOrNull(field.confidence),
          quote: stringOrNull(field.quote),
          extraction
        }
      ])
    }
  }

  return facts
}

/** Прочтения с различающимися значениями: повтор одного и того же значения расхождением не считается. */
function distinctValues(candidates: FactCandidate[]): FactCandidate[] {
  return candidates.filter(
    (candidate, index) => candidates.findIndex(other => sameValue(other.value, candidate.value)) === index
  )
}

/** Сравнение значений: у строк не считаются расхождением регистр и лишние пробелы. */
function sameValue(left: unknown, right: unknown): boolean {
  if (typeof left === 'string' && typeof right === 'string') {
    return left.trim().replace(/\s+/g, ' ').toLowerCase() === right.trim().replace(/\s+/g, ' ').toLowerCase()
  }

  return JSON.stringify(left) === JSON.stringify(right)
}

/** Источник значения глазами инженера — имя загруженного файла, а не идентификатор ассета. */
function sourceName(assets: MediaAssetEntity[], extraction: ExtractionResultEntity): string {
  return assets.find(asset => asset.id === extraction.assetId)?.originalName ?? extraction.assetId ?? extraction.id
}

/**
 * Расхождение между источниками — замечание уровня error на обе записи: значение в датасет
 * не перенесено, и выбрать верное прочтение может только человек. Внутри одного документа
 * такое расхождение — warn, потому что инженер видит его до приёма записи; здесь записи уже
 * приняты, и пассивное замечание на принятой записи никто бы не открыл. error закрывает
 * приём «в один клик»: расхождение снимается осознанной правкой или отклонением.
 */
export function conflictFinding(conflict: FactConflict): CriticFinding {
  const variants = conflict.variants
    .map(
      variant =>
        `«${JSON.stringify(variant.value)}» (${variant.source}${variant.quote ? `, цитата: ${variant.quote}` : ', без цитаты'})`
    )
    .join(' и ')

  // severity=warn, а не error: расхождение находится уже после приёма записей, и сигналом
  // служит их возврат в очередь ревью. Блокировка accept поверх этого создавала тупик —
  // снять замечание с уцелевшего источника может только пересборка, а она идёт после приёма.
  return {
    path: conflict.path,
    issue: `Источники расходятся в значении этого поля: ${variants}. Значение в датасет не перенесено.`,
    severity: 'warn',
    suggestion:
      'Сверить источники, исправить неверное извлечение правкой (edit) или отклонить его (reject) и пересобрать датасет.'
  }
}

/**
 * Черновики текстов разделов (section-writer). Сюда доезжают только записи, прошедшие ревью:
 * их отбирает DatasetService.rebuild, как и все остальные извлечения. Черновик ложится на
 * карточку своей конструкции; конструкции нет в датасете (её дефекты отклонены на ревью) —
 * тексту некуда лечь, и он молча не применяется.
 */
function applySectionDrafts(
  extractions: ExtractionResultEntity[],
  constructions: Record<string, unknown>[],
  provenance: Provenance
): void {
  for (const extraction of extractions) {
    if (extraction.type !== 'section_draft') {
      continue
    }

    const payload = effectivePayload(extraction)
    const field = SECTION_FIELDS.find(name => name === payload.field)
    const index = constructions.findIndex(construction => construction.key === payload.key)

    if (!field || index < 0 || typeof payload.text !== 'string' || payload.text.length === 0) {
      continue
    }

    constructions[index][field] = payload.text
    provenance[`constructions[${index}].${field}`] = llmSource(extraction, extraction.confidence)
  }
}

interface DefectGroup {
  source: ProvenanceEntry
  defects: Array<{ value: Record<string, unknown>; source: ProvenanceEntry }>
}

/** Дефекты по ключу элемента конвейера: куда его отнести — в конструкции или системы — решает вызывающий. */
function groupDefects(
  assets: MediaAssetEntity[],
  defects: Map<string, ExtractionResultEntity>
): Map<string, DefectGroup> {
  const groups = new Map<string, DefectGroup>()

  for (const asset of assets) {
    const extraction = defects.get(asset.id)
    const elementKey = extraction ? elementKeyOf(extraction, undefined) : null

    if (!extraction || !elementKey) {
      continue
    }

    const group = groups.get(elementKey) ?? { source: llmSource(extraction, extraction.confidence), defects: [] }
    const payload = effectivePayload(extraction)
    const items = Array.isArray(payload.defects) ? payload.defects : []

    for (const item of items) {
      if (!isPlainObject(item) || typeof item.text !== 'string') {
        continue
      }

      const cause = DATASET_CAUSE_BY_HYPOTHESIS[item.cause_hypothesis as keyof typeof DATASET_CAUSE_BY_HYPOTHESIS]

      group.defects.push({
        value: { text: item.text, ...(cause ? { cause } : {}) },
        source: llmSource(extraction, numberOrNull(item.confidence))
      })
    }

    groups.set(elementKey, group)
  }

  return groups
}

function byAsset(
  extractions: ExtractionResultEntity[],
  type: ExtractionResultEntity['type']
): Map<string, ExtractionResultEntity> {
  const map = new Map<string, ExtractionResultEntity>()

  for (const extraction of extractions.filter(extraction => extraction.type === type && extraction.assetId)) {
    map.set(extraction.assetId as string, extraction)
  }

  return map
}

/** Ключ элемента конвейера: разбор дефекта важнее классификации кадра, значение вне словаря игнорируется. */
function elementKeyOf(
  defect: ExtractionResultEntity | undefined,
  classification: ExtractionResultEntity | undefined
): keyof typeof CONSTRUCTION_BY_ELEMENT | null {
  for (const extraction of [defect, classification]) {
    const elementKey = extraction ? stringOrNull(effectivePayload(extraction).element_key) : null

    if (elementKey && (ELEMENT_KEYS as readonly string[]).includes(elementKey)) {
      return elementKey as keyof typeof CONSTRUCTION_BY_ELEMENT
    }
  }

  return null
}

function photoCaption(
  asset: MediaAssetEntity,
  defect: ExtractionResultEntity | undefined,
  classification: ExtractionResultEntity | undefined
): string {
  const fromDefect = defect ? stringOrNull(effectivePayload(defect).caption) : null
  const fromClassification = classification ? stringOrNull(effectivePayload(classification).reason) : null

  return fromDefect ?? fromClassification ?? asset.originalName
}

function llmSource(extraction: ExtractionResultEntity, confidence: number | null, quote?: string | null): ProvenanceEntry {
  return {
    method: 'llm',
    // У черновика текста файла-источника нет: запись происхождения обходится без assetId.
    ...(extraction.assetId ? { assetId: extraction.assetId } : {}),
    extractionId: extraction.id,
    ...(confidence === null ? {} : { confidence }),
    ...(quote ? { quote } : {}),
    ...(extraction.reviewedBy ? { reviewedBy: extraction.reviewedBy } : {})
  }
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}
