import Ajv from 'ajv'
import type { ValidateFunction } from 'ajv'

import { DEFECT_CAUSES, ELEMENT_KEYS } from '../ingest.constants'

/** Версия схем выходов LLM: пишется в каждый extraction_result. */
export const SCHEMA_VERSION = '1.0.0'

export const MEDIA_TYPES = [
  'defect_photo',
  'general_view',
  'passport_doc_page',
  'drawing_screenshot',
  'document_scan',
  'irrelevant'
] as const

export const IMAGE_QUALITIES = ['ok', 'blurry', 'dark', 'overexposed'] as const

export const SEVERITY_HINTS = ['minor', 'moderate', 'critical'] as const

export interface MediaClassification {
  type: (typeof MEDIA_TYPES)[number]
  element_key: string | null
  quality: (typeof IMAGE_QUALITIES)[number]
  reason: string
}

export interface DefectExtraction {
  element_key: string | null
  caption: string
  not_visible: boolean
  defects: Array<{
    text: string
    cause_hypothesis?: string | null
    severity_hint: (typeof SEVERITY_HINTS)[number]
    confidence: number
  }>
}

const ajv = new Ajv({ allErrors: true })

export const mediaClassificationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['type', 'element_key', 'quality', 'reason'],
  properties: {
    type: { enum: MEDIA_TYPES },
    element_key: { anyOf: [{ enum: ELEMENT_KEYS }, { type: 'null' }] },
    quality: { enum: IMAGE_QUALITIES },
    reason: { type: 'string', maxLength: 1000 }
  }
} as const

export const defectExtractionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['element_key', 'caption', 'not_visible', 'defects'],
  properties: {
    element_key: { anyOf: [{ enum: ELEMENT_KEYS }, { type: 'null' }] },
    caption: { type: 'string', maxLength: 200 },
    not_visible: { type: 'boolean' },
    defects: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'severity_hint', 'confidence'],
        properties: {
          text: { type: 'string', minLength: 1, maxLength: 2000 },
          cause_hypothesis: { anyOf: [{ enum: DEFECT_CAUSES }, { type: 'null' }] },
          severity_hint: { enum: SEVERITY_HINTS },
          confidence: { type: 'number', minimum: 0, maximum: 1 }
        }
      }
    }
  }
} as const

export const validateMediaClassification = ajv.compile<MediaClassification>(mediaClassificationSchema)
export const validateDefectExtraction = ajv.compile<DefectExtraction>(defectExtractionSchema)

/** Ответ модели не прошёл JSON Schema — повод для одного повтора с фидбеком, дальше FAILED. */
export class SchemaValidationError extends Error {}

export function validateOutput<T>(validate: ValidateFunction<T>, data: unknown): T {
  if (!validate(data)) {
    throw new SchemaValidationError(ajv.errorsText(validate.errors, { dataVar: 'response' }))
  }

  return data
}
