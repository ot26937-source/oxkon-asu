/**
 * Версия конвейера: меняется, когда меняется семантика уже пройденных стадий.
 * Добавление веток для новых видов файлов (frames, text, pages) её не двигает: над фотографиями
 * стадии делают ровно то же, что и раньше, а сброс версии заставил бы переплатить LLM
 * за повторный разбор всего уже разобранного.
 */
export const PIPELINE_VERSION = '1.0.0'

export const INGEST_STAGES = ['preprocess', 'classify', 'extract', 'passport', 'frames', 'text', 'pages'] as const

export type IngestStage = (typeof INGEST_STAGES)[number]

export const QUEUE_BY_STAGE: Record<IngestStage, string> = {
  preprocess: 'ingest.preprocess',
  classify: 'ingest.classify',
  extract: 'ingest.extract',
  passport: 'ingest.passport',
  frames: 'ingest.frames',
  text: 'ingest.text',
  pages: 'ingest.pages'
}

/** Версии промптов, которыми сейчас работает конвейер (файлы prompts/{name}/{version}.md). */
export const STAGE_PROMPT = {
  preprocess: null,
  classify: { name: 'media-classifier', version: '1.1.0' },
  extract: { name: 'defect-extractor', version: '1.1.0' },
  passport: { name: 'passport-extractor', version: '1.1.0' },
  frames: null,
  text: { name: 'text-structurer', version: '1.3.0' },
  pages: null
} as const satisfies Record<IngestStage, { name: string; version: string } | null>

/** Самопроверка датасета запускается по версии датасета, а не по ассету: очереди у неё нет. */
export const CRITIC_PROMPT = { name: 'dataset-critic', version: '1.0.0' } as const

export const CRITIC_STAGE = 'critic'

/** Стадии без LLM участвуют в jobId с этим значением — иначе ключ был бы неполным. */
export const NO_PROMPT = 'none'

export function promptVersionForStage(stage: IngestStage): string {
  return STAGE_PROMPT[stage]?.version ?? NO_PROMPT
}

/**
 * Идемпотентность: повторная постановка той же работы схлопывается по этому ключу.
 * Разделитель "|", а не ":" — двоеточие BullMQ в custom job id запрещает (это разделитель ключей Redis).
 */
export function buildJobId(assetId: string, stage: IngestStage, promptVersion: string): string {
  return `${assetId}|${stage}|${PIPELINE_VERSION}|${promptVersion}`
}

/** Закрытый список ключей конструкций для element_key: LLM выбирает только из него. */
export const ELEMENT_KEYS = [
  'foundations',
  'blind_area',
  'plinth',
  'facade_walls',
  'wall_panels',
  'partitions',
  'floor_slabs',
  'attic_floor',
  'roof_structures',
  'roof_covering',
  'balconies',
  'stairs',
  'windows_doors',
  'entrance_groups',
  'floors',
  'engineering_systems'
] as const

/** Закрытый список причин дефектов (DEFECT_CAUSES спецификации). */
export const DEFECT_CAUSES = [
  'long_operation_without_repair',
  'atmospheric',
  'dynamic_impact',
  'operation_violation',
  'poor_construction_works'
] as const

/** Процессоры очередей поднимаются только в роли worker: HTTP-процесс не должен молотить LLM-джобы. */
export function isWorkerRole(): boolean {
  return process.env.ROLE === 'worker'
}
