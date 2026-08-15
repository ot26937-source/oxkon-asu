import Ajv from 'ajv'
import type { ValidateFunction } from 'ajv'

import { DEFECT_CAUSES, ELEMENT_KEYS } from '../ingest.constants'
import { PASSPORT_FIELDS } from './passport.fields'
import type { PassportFieldSpec } from './passport.fields'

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

export const CRITIC_SEVERITIES = ['info', 'warn', 'error'] as const

/** Значение строки паспорта: величина, уверенность, страница и дословное основание. */
export interface PassportField {
  value: string | number | boolean | { kpa: number; kgf_m2: number } | null
  confidence: number
  page: number | null
  quote: string | null
}

/**
 * Выход passport-extractor: плоская карта «путь в датасете → значение» плюс служебные флаги.
 * Плоские пути — контракт со сборкой датасета: она кладёт значения ровно по этим путям.
 */
export type PassportExtraction = Record<string, PassportField | boolean | undefined>

/** Факт из текстового документа: значение, уверенность и дословное основание в тексте. */
export interface TextFact {
  value: PassportField['value']
  confidence: number
  quote: string | null
}

/** Противоречие внутри документа: по одному пути в тексте написаны разные значения. */
export interface TextFactConflict {
  path: string
  variants: Array<{ value: PassportField['value']; quote: string }>
}

/**
 * Выход text-structurer. Факты лежат под теми же путями датасета, что и строки паспорта:
 * номенклатура одна, меняется только источник (текст вместо страницы паспорта).
 */
export interface TextExtraction {
  facts: Record<string, TextFact>
  conflicts: TextFactConflict[]
}

/**
 * Выход section-writer: абзац раздела 5.x либо отказ его писать.
 * Ровно одно из двух заполнено — «пустой текст» ответом не считается.
 */
export interface SectionDraft {
  text: string | null
  refusal: string | null
}

/** Замечание dataset-critic; type, а не interface — чтобы ложилось в findings jsonb как есть. */
export type CriticFinding = {
  path: string
  issue: string
  severity: (typeof CRITIC_SEVERITIES)[number]
  suggestion?: string | null
}

export interface CriticReport {
  findings: CriticFinding[]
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

const PASSPORT_VALUE_SCHEMA = {
  text: { type: 'string', minLength: 1, maxLength: 2000 },
  integer: { type: 'integer', minimum: 0 },
  number: { type: 'number', exclusiveMinimum: 0 },
  boolean: { type: 'boolean' },
  date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
  load: {
    type: 'object',
    additionalProperties: false,
    required: ['kpa', 'kgf_m2'],
    properties: { kpa: { type: 'number', minimum: 0 }, kgf_m2: { type: 'number', minimum: 0 } }
  }
} as const

function passportFieldSchema(spec: PassportFieldSpec): Record<string, unknown> {
  const value = spec.kind === 'enum' ? { enum: spec.values } : PASSPORT_VALUE_SCHEMA[spec.kind]

  return {
    type: 'object',
    additionalProperties: false,
    required: ['value', 'confidence', 'page', 'quote'],
    properties: {
      value: { anyOf: [value, { type: 'null' }] },
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      page: { anyOf: [{ type: 'integer', minimum: 1 }, { type: 'null' }] },
      quote: { anyOf: [{ type: 'string', minLength: 1, maxLength: 1000 }, { type: 'null' }] }
    },
    // Значение без дословной цитаты — догадка модели: такой ответ отклоняется валидатором.
    anyOf: [{ properties: { value: { type: 'null' } } }, { properties: { quote: { type: 'string', minLength: 1 } } }]
  }
}

export const passportExtractionSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    not_a_passport: { type: 'boolean' },
    address_mismatch: { type: 'boolean' },
    ...Object.fromEntries(Object.entries(PASSPORT_FIELDS).map(([path, spec]) => [path, passportFieldSchema(spec)]))
  }
}

/** Значение факта без страницы: в тексте нумерация страниц не видна, основание — цитата. */
function textFactSchema(spec: PassportFieldSpec): Record<string, unknown> {
  const value = spec.kind === 'enum' ? { enum: spec.values } : PASSPORT_VALUE_SCHEMA[spec.kind]

  return {
    type: 'object',
    additionalProperties: false,
    required: ['value', 'confidence', 'quote'],
    properties: {
      value: { anyOf: [value, { type: 'null' }] },
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      quote: { anyOf: [{ type: 'string', minLength: 1, maxLength: 1000 }, { type: 'null' }] }
    },
    // Значение без дословной цитаты — догадка модели: такой ответ отклоняется валидатором.
    anyOf: [{ properties: { value: { type: 'null' } } }, { properties: { quote: { type: 'string', minLength: 1 } } }]
  }
}

export const textExtractionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['facts', 'conflicts'],
  properties: {
    facts: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(
        Object.entries(PASSPORT_FIELDS).map(([path, spec]) => [path, textFactSchema(spec)])
      )
    },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'variants'],
        properties: {
          path: { enum: Object.keys(PASSPORT_FIELDS) },
          // Один вариант — не противоречие, а способ модели отметить сомнительное значение
          // (замерено на живой модели: так она сбрасывает то, что не решилась записать фактом).
          // Такую запись нормализует mergeChunkResults; браковать из-за неё весь ответ,
          // теряя полтора десятка верно прочитанных фактов, — несоразмерно.
          variants: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['value', 'quote'],
              properties: {
                // Тип значения здесь не сужается: смысл записи — показать инженеру
                // оба прочтения как есть, а не привести их к типу поля.
                value: { not: { type: 'null' } },
                quote: { type: 'string', minLength: 1, maxLength: 1000 }
              }
            }
          }
        }
      }
    }
  }
} as const

export const sectionDraftSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'refusal'],
  properties: {
    // Абзац раздела: списки и переносы строк шаблон не оформит, поэтому текст сплошной.
    text: { anyOf: [{ type: 'string', minLength: 40, maxLength: 3000, pattern: '^[^\\n]+$' }, { type: 'null' }] },
    refusal: { anyOf: [{ type: 'string', minLength: 1, maxLength: 500 }, { type: 'null' }] }
  },
  // Либо текст, либо отказ: ответ с обоими значениями (как и с двумя null) отбраковывается.
  oneOf: [
    { properties: { text: { type: 'string' }, refusal: { type: 'null' } } },
    { properties: { text: { type: 'null' }, refusal: { type: 'string' } } }
  ]
} as const

export const criticReportSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'issue', 'severity'],
        properties: {
          path: { type: 'string', minLength: 1, maxLength: 200 },
          issue: { type: 'string', minLength: 1, maxLength: 2000 },
          severity: { enum: CRITIC_SEVERITIES },
          suggestion: { anyOf: [{ type: 'string', maxLength: 2000 }, { type: 'null' }] }
        }
      }
    }
  }
} as const

export const validateMediaClassification = ajv.compile<MediaClassification>(mediaClassificationSchema)
export const validateDefectExtraction = ajv.compile<DefectExtraction>(defectExtractionSchema)
export const validatePassportExtraction = ajv.compile<PassportExtraction>(passportExtractionSchema)
export const validateTextExtraction = ajv.compile<TextExtraction>(textExtractionSchema)
export const validateSectionDraft = ajv.compile<SectionDraft>(sectionDraftSchema)
export const validateCriticReport = ajv.compile<CriticReport>(criticReportSchema)

/** Ответ модели не прошёл JSON Schema — повод для одного повтора с фидбеком, дальше FAILED. */
export class SchemaValidationError extends Error {}

export function validateOutput<T>(validate: ValidateFunction<T>, data: unknown): T {
  if (!validate(data)) {
    throw new SchemaValidationError(ajv.errorsText(validate.errors, { dataVar: 'response' }))
  }

  return data
}
