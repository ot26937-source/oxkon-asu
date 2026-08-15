import { DEFECT_CAUSES, ELEMENT_KEYS } from '../ingest/ingest.constants'

/** Версия схемы датасета (совпадает с schema_version эталонного набора doc-render). */
export const DATASET_SCHEMA_VERSION = '0.1.0'

type ElementKey = (typeof ELEMENT_KEYS)[number]

type DefectCause = (typeof DEFECT_CAUSES)[number]

/**
 * Конструкция датасета для ключа элемента конвейера (§3.1 спецификации).
 * Ключи датасета и ключи конвейера — разные словари: сопоставление задаётся здесь,
 * а не догадками LLM. null — элемент не конструкция (инженерные системы идут в systems[]).
 */
export const CONSTRUCTION_BY_ELEMENT: Record<
  ElementKey,
  { key: string; title: string; loadBearing: boolean } | null
> = {
  foundations: { key: 'foundations', title: 'Фундаменты', loadBearing: true },
  blind_area: { key: 'blind_area', title: 'Отмостка', loadBearing: false },
  plinth: { key: 'plinth', title: 'Цоколь', loadBearing: false },
  facade_walls: { key: 'walls_external', title: 'Наружные стены', loadBearing: true },
  wall_panels: { key: 'wall_panels', title: 'Наружные стеновые панели', loadBearing: true },
  partitions: { key: 'partitions', title: 'Перегородки', loadBearing: false },
  floor_slabs: { key: 'floors_slabs', title: 'Междуэтажные перекрытия', loadBearing: true },
  attic_floor: { key: 'floors_attic', title: 'Чердачное перекрытие', loadBearing: true },
  roof_structures: { key: 'roof_structures', title: 'Несущие конструкции крыши', loadBearing: true },
  roof_covering: { key: 'roofing', title: 'Кровельное покрытие', loadBearing: false },
  balconies: { key: 'balconies', title: 'Балконные плиты', loadBearing: true },
  stairs: { key: 'stairs', title: 'Лестничные марши и площадки', loadBearing: true },
  windows_doors: { key: 'openings', title: 'Заполнения оконных и дверных проёмов', loadBearing: false },
  entrance_groups: { key: 'entrance_groups', title: 'Входные группы', loadBearing: false },
  floors: { key: 'floors_finish', title: 'Полы', loadBearing: false },
  engineering_systems: null
}

/** Единственный элемент конвейера, дефекты которого идут не в constructions[], а в systems[] (§3.2). */
export const SYSTEM_ELEMENT_KEY = 'engineering_systems' satisfies ElementKey

/** Причины дефектов: словарь конвейера → словарь датасета (DEFECT_CAUSES doc-render). */
export const DATASET_CAUSE_BY_HYPOTHESIS: Record<DefectCause, string> = {
  long_operation_without_repair: 'long_operation_without_repair',
  atmospheric: 'atmospheric_impact',
  dynamic_impact: 'dynamic_impact',
  operation_violation: 'operation_rules_violation',
  poor_construction_works: 'poor_construction_works'
}

const HUMAN_ONLY_PATHS = ['overall.mech_safety', 'overall.repairability', 'overall.conclusion']

/**
 * Категории технического состояния и вердикты ставит только человек: LLM их не пишет никогда
 * (риск №1 плана — галлюцинация в категории стоит дороже всех остальных).
 */
export function isHumanOnlyPath(path: string): boolean {
  return HUMAN_ONLY_PATHS.includes(path) || path === 'overall.category' || path.endsWith('.category')
}
