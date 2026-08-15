/** Как значение попало в датасет: llm — из проверенного извлечения, manual — из правки инженера. */
export interface ProvenanceEntry {
  method: 'llm' | 'manual'
  assetId?: string
  extractionId?: string
  confidence?: number
  quote?: string
  reviewedBy?: string
}

/** Путь в датасете → происхождение значения. Пути массивов — с индексом: constructions[0].defects[1]. */
export type Provenance = Record<string, ProvenanceEntry>
