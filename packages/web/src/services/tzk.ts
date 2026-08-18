// Type Imports
import type {
  Building,
  DatasetVersionSummary,
  DocumentJob,
  ExtractionResult,
  IngestSummary,
  MediaAsset,
  ObjectDataset,
  ObjectProgress
} from '@/types/apps/tzkTypes'

import { backendFetchJson } from './backend'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Автор действия для бэкенда: им подписываются решения инженера (ревью, версии датасета).
 * Идентификатор не из бэкенда (учётка стороннего провайдера, тестовая сессия) не отправляем:
 * бэкенд отвечает на такой заголовок 500, а без заголовка работает штатно — раздел не должен
 * падать целиком из-за того, что действие некому подписать.
 */
const asUser = (userId?: string): Record<string, string> =>
  userId && UUID.test(userId) ? { 'x-user-id': userId } : {}

/** Чтение бэкенда как есть: статус нужен route handler'ам, чтобы отдать его браузеру. */
export async function tzkGet<T>(path: string, userId?: string) {
  return backendFetchJson<T>(path, { cache: 'no-store', headers: asUser(userId) })
}

/** Проброс мутации из route handler: тело уходит как есть, статус возвращается вызывающему. */
export async function tzkSend(path: string, method: string, body: string, userId?: string) {
  return backendFetchJson<unknown>(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...asUser(userId) },
    body: body || '{}'
  })
}

/** Загрузка файлов: multipart пересобирается, чтобы fetch проставил свой boundary. */
export async function tzkUpload(path: string, form: FormData, userId?: string) {
  return backendFetchJson<unknown>(path, { method: 'POST', body: form, headers: asUser(userId) })
}

const listOrEmpty = <T>({ res, data }: { res: Response; data: T[] | null }): T[] => (res.ok && data ? data : [])

const oneOrNull = <T>({ res, data }: { res: Response; data: T | null }): T | null => (res.ok ? data : null)

export async function listBuildings(): Promise<Building[]> {
  return listOrEmpty(await tzkGet<Building[]>('/building-passport'))
}

export async function getBuilding(id: string): Promise<Building | null> {
  return oneOrNull(await tzkGet<Building>(`/building-passport/${id}`))
}

export async function listAssets(buildingId: string): Promise<MediaAsset[]> {
  return listOrEmpty(await tzkGet<MediaAsset[]>(`/objects/${buildingId}/assets`))
}

export async function getIngestSummary(buildingId: string): Promise<IngestSummary> {
  return oneOrNull(await tzkGet<IngestSummary>(`/objects/${buildingId}/ingest/summary`)) ?? { assets: 0, stages: [] }
}

export async function listExtractions(buildingId: string): Promise<ExtractionResult[]> {
  return listOrEmpty(await tzkGet<ExtractionResult[]>(`/objects/${buildingId}/extractions`))
}

/** null — датасет ещё ни разу не собирали (бэкенд отвечает 404). */
export async function getDataset(buildingId: string, version?: number): Promise<ObjectDataset | null> {
  const query = version ? `?version=${version}` : ''

  return oneOrNull(await tzkGet<ObjectDataset>(`/objects/${buildingId}/dataset${query}`))
}

export async function listDatasetVersions(buildingId: string): Promise<DatasetVersionSummary[]> {
  return listOrEmpty(await tzkGet<DatasetVersionSummary[]>(`/objects/${buildingId}/dataset/versions`))
}

export async function listDocuments(buildingId: string): Promise<DocumentJob[]> {
  return listOrEmpty(await tzkGet<DocumentJob[]>(`/documents?buildingId=${buildingId}`))
}

/** Сводка состояния объекта для списка и шапки карточки. */
export async function getObjectProgress(buildingId: string): Promise<ObjectProgress> {
  const [assets, ingest, dataset] = await Promise.all([
    listAssets(buildingId),
    getIngestSummary(buildingId),
    getDataset(buildingId)
  ])

  return {
    assets: assets.length,
    ingest,
    dataset: dataset ? { version: dataset.version, status: dataset.status } : null
  }
}
