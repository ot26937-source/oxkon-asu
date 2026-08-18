// Type Imports
import type { ThemeColor } from '@core/types'
import type {
  AssetStatus,
  DatasetStatus,
  DocumentMode,
  ExtractionType,
  FindingSeverity,
  IngestStage,
  JobStatus,
  MediaKind,
  ReviewStatus,
  SemanticType
} from '@/types/apps/tzkTypes'

export type StatusMeta = { label: string; color: ThemeColor }

export const mediaKindLabels: Record<MediaKind, string> = {
  unknown: 'Не определён',
  photo: 'Фото',
  passport_page: 'Страница паспорта',
  video: 'Видео',
  video_frame: 'Кадр видео',
  document: 'Документ',
  pdf_page: 'Страница PDF'
}

export const semanticTypeLabels: Record<SemanticType, string> = {
  defect_photo: 'Фото дефекта',
  general_view: 'Общий вид',
  passport_doc_page: 'Страница паспорта',
  drawing_screenshot: 'Чертёж',
  document_scan: 'Скан документа',
  irrelevant: 'Не по теме'
}

/** Качество снимка из ответа классификатора (IMAGE_QUALITIES бэкенда). */
export const imageQualityLabels: Record<string, string> = {
  ok: 'Нормальное',
  blurry: 'Смазано',
  dark: 'Затемнено',
  overexposed: 'Пересвет'
}

/** Конструкции конвейера (ELEMENT_KEYS): подписи те же, что у конструкций датасета. */
export const elementKeyLabels: Record<string, string> = {
  foundations: 'Фундаменты',
  blind_area: 'Отмостка',
  plinth: 'Цоколь',
  facade_walls: 'Наружные стены',
  wall_panels: 'Наружные стеновые панели',
  partitions: 'Перегородки',
  floor_slabs: 'Междуэтажные перекрытия',
  attic_floor: 'Чердачное перекрытие',
  roof_structures: 'Несущие конструкции крыши',
  roof_covering: 'Кровельное покрытие',
  balconies: 'Балконные плиты',
  stairs: 'Лестничные марши и площадки',
  windows_doors: 'Заполнения оконных и дверных проёмов',
  entrance_groups: 'Входные группы',
  floors: 'Полы',
  engineering_systems: 'Инженерные системы'
}

/** Закрытый список причин дефектов (DEFECT_CAUSES). */
export const defectCauseLabels: Record<string, string> = {
  long_operation_without_repair: 'Длительная эксплуатация без ремонта',
  atmospheric: 'Атмосферное воздействие',
  dynamic_impact: 'Динамическое воздействие',
  operation_violation: 'Нарушение правил эксплуатации',
  poor_construction_works: 'Некачественное производство работ'
}

/** Выраженность повреждения на снимке (SEVERITY_HINTS). Это не категория состояния: её ставит человек. */
export const severityHintMeta: Record<string, StatusMeta> = {
  minor: { label: 'Незначительный', color: 'info' },
  moderate: { label: 'Умеренный', color: 'warning' },
  critical: { label: 'Критический', color: 'error' }
}

/**
 * Строки паспорта здания: путь значения в датасете → подпись строки (PASSPORT_FIELDS бэкенда,
 * в том же порядке — по нему поля показываются в порядке строк паспорта).
 */
export const passportFieldLabels: Record<string, string> = {
  'object.address': 'Адрес',
  'building.passport_date': 'Дата составления паспорта',
  'object.type_name': 'Назначение объекта',
  'building.project_type': 'Тип проекта',
  'building.floors': 'Число этажей',
  'building.owner.name': 'Собственник объекта',
  'building.owner.address': 'Адрес собственника',
  'building.responsibility': 'Уровень ответственности',
  'building.year_built': 'Год ввода в эксплуатацию',
  'building.structural_type': 'Конструктивный тип объекта',
  'building.plan_form': 'Форма объекта в плане',
  'building.scheme_ref': 'Схема объекта',
  'building.year_project': 'Год разработки проекта',
  'building.basement.exists': 'Наличие подвала',
  'building.basement.height': 'Высота подвала',
  'building.height_config': 'Конфигурация объекта по высоте',
  'building.reconstructions': 'Сведения о реконструкциях',
  'building.height': 'Высота объекта',
  'building.dims_axes.l': 'Длина объекта в осях',
  'building.dims_axes.w': 'Ширина объекта в осях',
  'building.volume': 'Строительный объём',
  'materials.load_bearing': 'Несущие конструкции',
  'materials.foundations': 'Фундаменты',
  'materials.columns': 'Колонны',
  'materials.girders': 'Ригели',
  'materials.floors': 'Перекрытия',
  'materials.roofing': 'Кровля',
  'materials.roof_structures': 'Несущие конструкции покрытия',
  'materials.walls': 'Стены',
  'materials.partitions': 'Перегородки',
  'materials.floor_finish': 'Полы',
  'materials.stairs_flights': 'Лестницы (марши)',
  'materials.stairs_landings': 'Лестницы (площадки)',
  'building.engineering.heating': 'Отопление',
  'building.engineering.ventilation': 'Вентиляция',
  'building.engineering.conditioning': 'Кондиционирование',
  'building.engineering.water': 'Водоснабжение',
  'building.engineering.sewer': 'Канализация',
  'building.engineering.process_pipes': 'Технологические трубопроводы',
  'building.engineering.electro': 'Электроснабжение',
  'building.engineering.fire_safety': 'Противопожарная безопасность',
  'climate.region': 'Район строительства',
  'climate.snow_district': 'Снеговой район',
  'climate.snow_load': 'Снеговая нагрузка',
  'climate.wind_district': 'Ветровой район',
  'climate.wind_load': 'Ветровая нагрузка'
}

export const assetStatusMeta: Record<AssetStatus, StatusMeta> = {
  registered: { label: 'Загружен', color: 'secondary' },
  processed: { label: 'Обработан', color: 'success' },
  failed: { label: 'Ошибка', color: 'error' }
}

export const stageLabels: Record<IngestStage, string> = {
  preprocess: 'Подготовка',
  classify: 'Классификация',
  extract: 'Дефекты',
  passport: 'Паспорт',
  frames: 'Кадры видео',
  text: 'Текст',
  pages: 'Страницы PDF'
}

export const jobStatusMeta: Record<JobStatus, StatusMeta> = {
  queued: { label: 'В очереди', color: 'secondary' },
  running: { label: 'В работе', color: 'info' },
  completed: { label: 'Готово', color: 'success' },
  failed: { label: 'Ошибка', color: 'error' }
}

export const extractionTypeLabels: Record<ExtractionType, string> = {
  media_classification: 'Классификация файла',
  defect_extraction: 'Дефекты',
  passport_extraction: 'Паспорт',
  section_draft: 'Черновик раздела'
}

export const reviewStatusMeta: Record<ReviewStatus, StatusMeta> = {
  pending_review: { label: 'На проверке', color: 'warning' },
  accepted: { label: 'Принято', color: 'success' },
  edited: { label: 'Исправлено', color: 'info' },
  rejected: { label: 'Отклонено', color: 'error' }
}

export const severityMeta: Record<FindingSeverity, StatusMeta> = {
  info: { label: 'Информация', color: 'info' },
  warn: { label: 'Предупреждение', color: 'warning' },
  error: { label: 'Ошибка', color: 'error' }
}

export const datasetStatusMeta: Record<DatasetStatus, StatusMeta> = {
  draft: { label: 'Черновик', color: 'warning' },
  approved: { label: 'Утверждён', color: 'success' }
}

export const documentModeLabels: Record<DocumentMode, string> = {
  draft: 'Черновик',
  final: 'Финальный'
}

export const provenanceMethodLabels = {
  llm: 'Модель',
  manual: 'Инженер'
} as const

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`

  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
}

export function formatAddress(address: { city: string; street: string; house: string }): string {
  return `${address.city}, ${address.street}, ${address.house}`
}
