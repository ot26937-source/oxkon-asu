/** Промпт черновиков текстов разделов (файл prompts/section-writer/{версия}.md). */
export const SECTION_WRITER_PROMPT = { name: 'section-writer', version: '1.0.0' } as const

/** Стадия в логах вызовов LLM: очереди у черновиков нет, вызов синхронный. */
export const DRAFTING_STAGE = 'section-writer'

/** Поля карточки конструкции, которые пишет модель (§3.1: остальное подставляет шаблон). */
export const SECTION_FIELDS = ['description', 'recommendation'] as const

export type SectionField = (typeof SECTION_FIELDS)[number]

/**
 * Записи паспорта здания, описывающие устройство конструкций: из них строится `description`.
 * Карта задана «строка паспорта → конструкции, об устройстве которых она говорит», а не
 * наоборот: одну строку паспорта («Стены», «Перекрытия», «Дверные блоки») заполняют сразу
 * несколько конструкций датасета, и в таком виде это видно прямо в структуре данных.
 *
 * Строки паспорта, описывающие здание целиком, а не отдельную конструкцию, в карте нет:
 * `materials.load_bearing` («Несущие конструкции» — и стены, и перекрытия сразу) описанием
 * наружных стен быть не может. Конструкции, которой не соответствует ни одна строка (цоколь),
 * в карте тоже нет: описание по ней не пишется, а не сочиняется по названию.
 */
export const CONSTRUCTIONS_BY_FACT_PATH: Record<string, string[]> = {
  'materials.foundations': ['foundations'],
  'materials.blind_area': ['blind_area'],
  'materials.walls': ['walls_external', 'walls_internal', 'wall_panels'],
  'materials.partitions': ['partitions'],
  'materials.floors': ['floors_slabs', 'floors_attic'],
  'materials.roof_structures': ['roof_structures'],
  'materials.roofing': ['roofing'],
  'materials.balconies': ['balconies'],
  'materials.stairs_flights': ['stairs'],
  'materials.stairs_landings': ['stairs'],
  'materials.windows': ['openings'],
  'materials.doors': ['openings', 'entrance_groups'],
  'materials.floor_finish': ['floors_finish']
}

/**
 * Куда инженер вносит часть строки паспорта, относящуюся к одной конструкции:
 * `materials.{key конструкции}` — например, `materials.walls_internal`. Схема датасета такие
 * ключи допускает (materials.additionalProperties), doc-render печатает их в 2.3 под названием
 * конструкции. Своя запись всегда важнее общей строки паспорта.
 */
export function ownFactPath(constructionKey: string): string {
  return `materials.${constructionKey}`
}

/** Как строка паспорта называется в тексте: модель пишет по label, а не по пути данных. */
export const FACT_LABELS: Record<string, string> = {
  'materials.foundations': 'Фундаменты',
  'materials.floors': 'Перекрытия',
  'materials.roofing': 'Кровля',
  'materials.roof_structures': 'Несущие конструкции покрытия',
  'materials.walls': 'Стены',
  'materials.partitions': 'Перегородки',
  'materials.floor_finish': 'Полы',
  'materials.stairs_flights': 'Лестницы (марши)',
  'materials.stairs_landings': 'Лестницы (площадки)',
  'materials.blind_area': 'Отмостка',
  'materials.balconies': 'Балконные плиты',
  'materials.windows': 'Оконные блоки',
  'materials.doors': 'Дверные блоки'
}
