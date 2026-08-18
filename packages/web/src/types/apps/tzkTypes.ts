// Типы раздела «Генерация документации → ТЗК».
// Соответствуют DTO бэкенда (packages/api/src/modules/{building-passport,media,ingest,dataset,documents}).

export type BuildingAddress = {
  id: string
  region: string
  city: string
  street: string
  house: string
  oktmo: string
  postalCode: string | null
}

export type Building = {
  id: string
  addressId: string
  cadastralNumber: string
  yearBuilt: number
  yearCommissioned: number
  floors: number
  undergroundFloors: number
  buildingType: string
  series: string
  isEmergency: boolean
  conditionState: string
  wearPercent: number
  wearDate: string
  entrances: number
  apartments: number
  balconies: number
  accessibleEnvironment: boolean
  culturalHeritage: boolean
  notes: string | null
  address: BuildingAddress
  createdAt: string
}

export type MediaKind = 'unknown' | 'photo' | 'passport_page' | 'video' | 'video_frame' | 'document' | 'pdf_page'

/** Тип, который проставил LLM-классификатор (MEDIA_TYPES бэкенда). */
export type SemanticType =
  | 'defect_photo'
  | 'general_view'
  | 'passport_doc_page'
  | 'drawing_screenshot'
  | 'document_scan'
  | 'irrelevant'

export type AssetStatus = 'registered' | 'processed' | 'failed'

export type MediaAsset = {
  id: string
  buildingId: string
  kind: MediaKind
  semanticType: SemanticType | null
  originalName: string
  folderPath: string | null
  mime: string
  bytes: number
  width: number | null
  height: number | null

  /** Производные: кадр видео и страница PDF помнят родителя. */
  parentAssetId: string | null
  timecodeMs: number | null
  pageNumber: number | null
  status: AssetStatus
  error: string | null
  createdAt: string
  updatedAt: string
}

export type AssetDetail = {
  asset: MediaAsset
  rawUrl: string
  previewUrl: string | null
}

export type UploadResult = {
  asset: MediaAsset
  deduplicated: boolean
}

export type ImportedAsset = {
  id: string
  originalName: string
  folderPath: string | null
  kind: MediaKind
  deduplicated: boolean
}

export type ImportResult = {
  batchId: string
  assets: ImportedAsset[]
}

export type IngestStage = 'preprocess' | 'classify' | 'extract' | 'passport' | 'frames' | 'text' | 'pages'

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed'

export type StageSummary = {
  stage: IngestStage
  queued: number
  running: number
  completed: number
  failed: number
}

export type IngestSummary = {

  /** Файлов объекта, пригодных для конвейера. */
  assets: number
  stages: StageSummary[]
}

export type IngestJob = {
  id: string
  assetId: string
  stage: IngestStage
  status: JobStatus
  attempts: number
  error: string | null
  pipelineVersion: string
  promptVersion: string
  llmLogS3Key: string | null
  startedAt: string | null
  finishedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ExtractionType = 'media_classification' | 'defect_extraction' | 'passport_extraction' | 'section_draft'

export type ReviewStatus = 'pending_review' | 'accepted' | 'edited' | 'rejected'

export type FindingSeverity = 'info' | 'warn' | 'error'

/** Замечание критика или сборки датасета. У устаревших заполнен obsoletedAt: они больше не блокируют accept. */
export type Finding = {
  path: string
  issue: string
  severity: FindingSeverity
  suggestion?: string | null
  source?: string
  obsoletedAt?: string | null
}

export type ExtractionResult = {
  id: string
  assetId: string | null
  buildingId: string

  /** Предмет записи без файла-источника (черновик раздела); у извлечений из медиа — null. */
  subjectKey: string | null
  type: ExtractionType

  /** Исходный ответ модели: не меняется никогда. */
  payload: Record<string, unknown>

  /** Правка инженера; в датасет идёт именно она, если задана. */
  reviewedPayload: Record<string, unknown> | null
  confidence: number | null
  schemaVersion: string
  promptVersion: string
  reviewStatus: ReviewStatus
  reviewComment: string | null
  reviewedBy: string | null
  findings: Finding[] | null
  createdAt: string
  updatedAt: string
}

export type ReviewAction = 'accept' | 'edit' | 'reject'

export type ReviewInput = {
  action: ReviewAction

  /** JSON merge patch поверх payload; обязателен для action='edit'. */
  patch?: Record<string, unknown>
  comment?: string
}

export type CriticReport = {
  version: number
  promptVersion: string
  findings: Finding[]

  /** Сколько извлечений получили замечания (остальные — без адресата). */
  attached: number
}

export type ProvenanceMethod = 'llm' | 'manual'

export type ProvenanceEntry = {
  method: ProvenanceMethod
  assetId?: string
  extractionId?: string
  confidence?: number
  quote?: string
  reviewedBy?: string
}

/** Путь в датасете → откуда взялось значение. Пути массивов — с индексом: constructions[0].defects[1]. */
export type Provenance = Record<string, ProvenanceEntry>

export type DatasetStatus = 'draft' | 'approved'

export type DatasetVersionSummary = {
  version: number
  status: DatasetStatus
  createdAt: string
  createdBy: string | null
  basedOnVersion: number | null
}

export type ObjectDataset = {
  id: string
  buildingId: string
  version: number
  status: DatasetStatus
  schemaVersion: string
  data: Record<string, unknown>
  provenance: Provenance
  basedOnVersion: number | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

/** Ответ doc-render о полноте датасета; приходит телом ответа 422 на утверждение. */
export type ValidationReport = {
  ok: boolean
  missing: string[]
  errors: string[]
}

/** Запись реестра шаблонов: key — стабильное имя, по нему запрашивают генерацию. */
export type DocumentTemplate = {
  id: string
  key: string
  name: string
  engine: string
  createdAt: string
}

export type TemplateVersion = {
  id: string
  templateId: string
  version: string
  status: 'active' | 'deprecated'
  changelog: string | null
  createdAt: string
}

export type DocumentMode = 'draft' | 'final'

export type DocumentArtifact = {
  type: 'docx' | 'pdf'
  presignedUrl: string
  sha256: string
  bytes: number
}

export type DocumentJob = {
  id: string
  buildingId: string
  status: JobStatus
  mode: DocumentMode
  templateVersion: string | null
  templateSha256: string | null
  datasetVersion: number
  artifacts: DocumentArtifact[]
  warnings: string[] | null
  error: string | null
  createdAt: string
}

export type CreateDocumentInput = {
  buildingId: string
  templateKey: string
  templateVersion?: string
  datasetVersion?: number
  mode: DocumentMode
  options?: Record<string, unknown>
}

export type DocumentJobCreated = {
  documentJobId: string
  status: JobStatus
}

/** Состояние обработки объекта: собирается из трёх запросов для списка и карточки. */
export type ObjectProgress = {
  assets: number
  ingest: IngestSummary
  dataset: Pick<ObjectDataset, 'version' | 'status'> | null
}
