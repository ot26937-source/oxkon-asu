import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In } from 'typeorm'
import type { Repository } from 'typeorm'

import { applyMergePatch, isPlainObject, mergePatchPaths } from '../../common/json-merge-patch'
import { ExtractionResultEntity } from '../ingest/entities/extraction-result.entity'
import type { CriticFinding } from '../ingest/schemas/llm-output.schemas'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { getAtPath, isDescendantPath, setAtPath } from './data-path'
import { assembleDataset, conflictFinding } from './dataset.assembler'
import type { AssembledDataset, FactConflict } from './dataset.assembler'
import { DATASET_SCHEMA_VERSION } from './dataset.constants'
import { DocRenderClient } from './doc-render.client'
import type { DatasetVersionDto } from './dto/dataset-version.dto'
import { ObjectDatasetEntity } from './entities/object-dataset.entity'
import type { Provenance } from './provenance'

/** Postgres: нарушение уникального индекса (buildingId, version). */
const UNIQUE_VIOLATION = '23505'

/** Сколько раз правка пересобирается поверх версии, которую успел записать конкурент. */
const INSERT_ATTEMPTS = 5

/** Метка источника: пересборка переписывает только свои замечания, чужие остаются на записи. */
const ASSEMBLY_SOURCE = 'dataset-assembly'

function isUniqueViolation(error: unknown): boolean {
  const { code, driverError } = error as { code?: string; driverError?: { code?: string } }

  return code === UNIQUE_VIOLATION || driverError?.code === UNIQUE_VIOLATION
}

interface VersionInput {
  data: Record<string, unknown>
  provenance: Provenance
  createdBy: string | null
}

@Injectable()
export class DatasetService {
  constructor(
    @InjectRepository(ObjectDatasetEntity) private readonly datasets: Repository<ObjectDatasetEntity>,
    @InjectRepository(ExtractionResultEntity) private readonly extractions: Repository<ExtractionResultEntity>,
    @InjectRepository(MediaAssetEntity) private readonly assets: Repository<MediaAssetEntity>,
    private readonly docRender: DocRenderClient
  ) {}

  async find(buildingId: string, version?: number): Promise<ObjectDatasetEntity> {
    const dataset =
      version === undefined ? await this.latest(buildingId) : await this.datasets.findOne({ where: { buildingId, version } })

    if (!dataset) {
      throw new NotFoundException(`Dataset of building ${buildingId}${version ? ` version ${version}` : ''} not found`)
    }

    return dataset
  }

  async versions(buildingId: string): Promise<DatasetVersionDto[]> {
    return this.datasets.find({
      where: { buildingId },
      order: { version: 'ASC' },
      select: ['version', 'status', 'createdAt', 'createdBy', 'basedOnVersion']
    })
  }

  /** Новая версия из проверенных извлечений: принятое ревью — единственный вход данных LLM в датасет. */
  async rebuild(buildingId: string, createdBy: string | null): Promise<ObjectDatasetEntity> {
    const [extractions, assets] = await Promise.all([
      this.extractions.find({
        where: { buildingId, reviewStatus: In(['accepted', 'edited']) },
        order: { createdAt: 'ASC' }
      }),
      this.assets.find({ where: { buildingId }, order: { createdAt: 'ASC' } })
    ])

    // Расхождения не зависят от предыдущей версии: повтор сборки при гонке даёт тот же список.
    let conflicts: FactConflict[] = []

    const dataset = await this.insertVersion(buildingId, previous => {
      const assembled = assembleDataset(extractions, assets)

      conflicts = assembled.conflicts

      if (previous) {
        overlayManualValues(assembled, previous)
      }

      return { data: assembled.data, provenance: assembled.provenance, createdBy }
    })

    await this.reportConflicts(extractions, conflicts)

    return dataset
  }

  /**
   * Расхождение между файлами возвращается инженеру замечанием на обе разошедшиеся записи:
   * в датасет значение не перенесено, а выбрать верное прочтение может только человек.
   * Замечания кладутся туда же, где их видит ревью, и блокировка приёма используется та же
   * (severity=error) — второй механики не заводится. Свои замечания пересборка переписывает
   * целиком: расхождение, которого больше нет, с записи снимается.
   */
  private async reportConflicts(extractions: ExtractionResultEntity[], conflicts: FactConflict[]): Promise<void> {
    const byExtraction = new Map<string, CriticFinding[]>()

    for (const conflict of conflicts) {
      const finding = conflictFinding(conflict)

      for (const variant of conflict.variants) {
        byExtraction.set(variant.extractionId, [...(byExtraction.get(variant.extractionId) ?? []), finding])
      }
    }

    const touched = extractions.filter(
      row => byExtraction.has(row.id) || (row.findings ?? []).some(finding => finding.source === ASSEMBLY_SOURCE)
    )

    if (touched.length === 0) {
      return
    }

    for (const row of touched) {
      const kept = (row.findings ?? []).filter(finding => finding.source !== ASSEMBLY_SOURCE)
      const added = (byExtraction.get(row.id) ?? []).map(finding => ({ ...finding, source: ASSEMBLY_SOURCE }))
      const merged = [...kept, ...added]

      row.findings = merged.length > 0 ? merged : null

      // Расхождение находится уже после приёма записи, поэтому блокировка accept тут не
      // сработает: возвращаем запись в очередь ревью, иначе инженер о потере не узнает.
      if (added.length > 0 && row.reviewStatus === 'accepted') {
        row.reviewStatus = 'pending_review'
      }
    }

    await this.extractions.save(touched)
  }

  /** Ручная правка (JSON merge patch) поверх последней версии → новая версия со статусом draft. */
  async patch(buildingId: string, patch: Record<string, unknown>, createdBy: string | null): Promise<ObjectDatasetEntity> {
    return this.insertVersion(buildingId, previous => {
      const data = applyMergePatch(previous?.data ?? {}, patch) as Record<string, unknown>
      const provenance: Provenance = { ...(previous?.provenance ?? {}) }
      const { assigned, removed } = mergePatchPaths(patch)

      for (const path of removed) {
        delete provenance[path]
        dropSubtree(provenance, path)
        detachAncestors(provenance, data, path)
      }

      for (const path of assigned) {
        provenance[path] = { method: 'manual', ...(createdBy ? { reviewedBy: createdBy } : {}) }
        dropSubtree(provenance, path)
        detachAncestors(provenance, data, path)
      }

      return { data, provenance, createdBy }
    })
  }

  /**
   * Утверждение версии: единственное изменение уже созданной строки — статус.
   * Данные утверждённой версии неизменны, поэтому документ по ней воспроизводим.
   */
  async approve(buildingId: string, version: number): Promise<ObjectDatasetEntity> {
    const dataset = await this.find(buildingId, version)

    if (dataset.status === 'approved') {
      return dataset
    }

    const report = await this.docRender.validate(dataset.data)

    if (!report.ok) {
      throw new UnprocessableEntityException(report)
    }

    dataset.status = 'approved'

    return this.datasets.save(dataset)
  }

  private async latest(buildingId: string): Promise<ObjectDatasetEntity | null> {
    return this.datasets.findOne({ where: { buildingId }, order: { version: 'DESC' } })
  }

  /**
   * Номер версии выдаёт уникальный индекс (buildingId, version), а не читающий запрос:
   * при параллельных правках проигравший гонку пересобирает свою версию поверх той,
   * которую записал конкурент. Правки выстраиваются в очередь, ни одна не теряется молча.
   */
  private async insertVersion(
    buildingId: string,
    build: (previous: ObjectDatasetEntity | null) => VersionInput
  ): Promise<ObjectDatasetEntity> {
    for (let attempt = 0; attempt < INSERT_ATTEMPTS; attempt += 1) {
      const previous = await this.latest(buildingId)
      const input = build(previous)

      try {
        return await this.datasets.save(
          this.datasets.create({
            buildingId,
            version: (previous?.version ?? 0) + 1,
            status: 'draft',
            schemaVersion: DATASET_SCHEMA_VERSION,
            data: input.data,
            provenance: input.provenance,
            basedOnVersion: previous?.version ?? null,
            createdBy: input.createdBy
          })
        )
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error
        }
      }
    }

    throw new ConflictException(
      `Dataset of building ${buildingId} is being edited concurrently: the patch was not applied, retry the request`
    )
  }
}

/**
 * Значения, введённые человеком, переживают пересборку: они накладываются поверх слоя LLM.
 * Правка массива (merge patch заменяет массив целиком) забирает весь массив под ручной контроль —
 * так и задумано: инженер, переписавший constructions, не должен получить их обратно от модели.
 */
function overlayManualValues(assembled: AssembledDataset, previous: ObjectDatasetEntity): void {
  const manual = Object.entries(previous.provenance ?? {}).filter(([, entry]) => entry.method === 'manual')

  for (const [path, entry] of manual) {
    const value = getAtPath(previous.data, path)

    if (value === undefined) {
      continue
    }

    setAtPath(assembled.data, path, structuredClone(value))
    assembled.provenance[path] = entry
  }

  for (const [path] of manual) {
    dropSubtree(assembled.provenance, path)
    detachAncestors(assembled.provenance, assembled.data, path)
  }
}

/** Записи provenance внутри поддерева больше не описывают данные — они замещены целиком. */
function dropSubtree(provenance: Provenance, path: string): void {
  for (const key of Object.keys(provenance)) {
    if (isDescendantPath(key, path) && provenance[key].method !== 'manual') {
      delete provenance[key]
    }
  }
}

/**
 * Ручная правка внутри поддерева отменяет запись LLM у предка: запись описывала объект целиком
 * (climate.snow_load — одно значение паспорта с цитатой), а часть его теперь ввёл человек, и под
 * его числом осталась бы цитата модели. Запись переселяется на соседние ветви предка, которых
 * правка не касалась, — их происхождение не меняется, — и снимается с самого предка.
 * Ручная запись предка остаётся: она по-прежнему описывает своё поддерево и нужна пересборке.
 */
function detachAncestors(provenance: Provenance, data: Record<string, unknown>, path: string): void {
  const segments = path.split('.')

  for (let depth = segments.length - 1; depth > 0; depth -= 1) {
    const ancestor = segments.slice(0, depth).join('.')
    const entry = provenance[ancestor]

    if (!entry || entry.method === 'manual') {
      continue
    }

    const value = getAtPath(data, ancestor)

    if (isPlainObject(value)) {
      for (const key of Object.keys(value)) {
        if (key !== segments[depth] && provenance[`${ancestor}.${key}`] === undefined) {
          provenance[`${ancestor}.${key}`] = entry
        }
      }
    }

    delete provenance[ancestor]
  }
}
