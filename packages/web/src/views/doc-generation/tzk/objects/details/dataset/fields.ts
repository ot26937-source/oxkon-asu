// Разделы формы ТЗК: какие поля датасета показывать и как их подписывать.
// Пути и обязательность взяты из схемы датасета doc-render
// (services/doc-render/data/object-dataset.schema.json).

export type FieldKind = 'text' | 'multiline' | 'number' | 'boolean' | 'select' | 'multiselect' | 'date' | 'month'

export type FieldOption = { value: string; label: string }

/** Поле формы; path — путь значения: точки, элементы массивов с индексом (constructions[0].category). */
export type FieldSpec = {
  path: string
  label: string
  kind?: FieldKind
  options?: FieldOption[]

  /** Обязательное поле схемы: без него версию не утвердить. */
  required?: boolean

  /** Поле на всю ширину строки. */
  wide?: boolean
}

export type SectionSpec = {
  key: string
  title: string
  fields: FieldSpec[]
}

export type ItemsSpec = {
  key: string
  title: string

  /** Путь массива в датасете. */
  basePath: string

  /** Поле записи, которым подписывается её карточка. */
  titlePath: string
  fields: FieldSpec[]

  /** Массивы внутри записи: дефекты, параметры систем. */
  nested?: { path: string; title: string; fields: FieldSpec[] }[]

  /** Показать фотографии записи по её photo_ids. */
  photos?: boolean

  /** Запись сама ссылается на файл (фотоматериалы) — показываем превью. */
  thumbnail?: boolean
}

/** Категории технического состояния по ГОСТ 31937-2024 (справочник CATEGORY_TS doc-render). */
export const categoryOptions: FieldOption[] = [
  { value: 'normative', label: 'Нормативное' },
  { value: 'serviceable', label: 'Работоспособное' },
  { value: 'limited_serviceable', label: 'Ограниченно-работоспособное' },
  { value: 'emergency', label: 'Аварийное' }
]

/** Причины возникновения дефектов (справочник DEFECT_CAUSES doc-render). */
export const causeOptions: FieldOption[] = [
  { value: 'long_operation_without_repair', label: 'Длительная эксплуатация без ремонта' },
  { value: 'atmospheric_impact', label: 'Атмосферные осадки и перепады температур' },
  { value: 'dynamic_impact', label: 'Динамическое (силовое) воздействие' },
  { value: 'combat_actions', label: 'Воздействие боевых действий' },
  { value: 'operation_rules_violation', label: 'Нарушение правил эксплуатации' },
  { value: 'poor_construction_works', label: 'Некачественные строительно-монтажные работы' }
]

const systemTypeOptions: FieldOption[] = [
  { value: 'electro', label: 'Электроснабжение' },
  { value: 'heating', label: 'Отопление' },
  { value: 'ventilation', label: 'Вентиляция' },
  { value: 'water', label: 'Водоснабжение' },
  { value: 'sewer', label: 'Водоотведение' },
  { value: 'storm', label: 'Ливневая канализация' }
]

const districtOptions = (values: string[]): FieldOption[] => values.map(value => ({ value, label: value }))

const HUMAN_ONLY_PATHS = ['overall.mech_safety', 'overall.repairability', 'overall.conclusion']

/**
 * Категории технического состояния и вердикты ставит только инженер: модель их не предлагает
 * принципиально (то же правило в бэкенде — isHumanOnlyPath в dataset.constants.ts).
 */
export function isHumanOnly(path: string): boolean {
  return HUMAN_ONLY_PATHS.includes(path) || path.endsWith('.category')
}

export function optionLabel(options: FieldOption[] | undefined, value: string): string {
  return options?.find(option => option.value === value)?.label ?? value
}

const defectFields: FieldSpec[] = [
  { path: 'text', label: 'Дефект', kind: 'multiline', required: true, wide: true },
  { path: 'cause', label: 'Причина', kind: 'select', options: causeOptions },
  { path: 'cause_text', label: 'Причина, дополнение текстом' }
]

/** Разделы формы в порядке документа: с полями (SectionSpec) или с записями массива (ItemsSpec). */
export const FORM_SECTIONS: (SectionSpec | ItemsSpec)[] = [
  {
    key: 'object',
    title: 'Объект и документ',
    fields: [
      { path: 'object.type_name', label: 'Тип объекта', required: true },
      { path: 'object.address', label: 'Адрес объекта', required: true, wide: true },
      { path: 'object.full_name', label: 'Полное наименование', wide: true },
      { path: 'object.photo_asset_id', label: 'Фото на титульном листе (asset id)' },
      { path: 'doc.object_code', label: 'Код объекта', required: true },
      { path: 'doc.cipher', label: 'Шифр' },
      { path: 'doc.cipher_sp', label: 'Шифр СП' },
      { path: 'doc.cipher_igi', label: 'Шифр ИГИ' },
      {
        path: 'doc.stage',
        label: 'Стадия',
        kind: 'select',
        required: true,
        options: [
          { value: 'П', label: 'П — проектная документация' },
          { value: 'ТО', label: 'ТО — техническое обследование' }
        ]
      },
      { path: 'doc.city', label: 'Город выпуска', required: true },
      { path: 'doc.year', label: 'Год выпуска', kind: 'number', required: true },
      { path: 'doc.approval_date', label: 'Дата утверждения', kind: 'date', required: true }
    ]
  },
  {
    key: 'parties',
    title: 'Исполнитель и заказчик',
    fields: [
      { path: 'contractor.name_full', label: 'Исполнитель, полное наименование', required: true, wide: true },
      { path: 'contractor.address', label: 'Адрес исполнителя', wide: true },
      { path: 'contractor.ogrn', label: 'ОГРН' },
      { path: 'contractor.inn', label: 'ИНН' },
      { path: 'contractor.kpp', label: 'КПП' },
      { path: 'contractor.sro_cert.number', label: 'Выписка СРО, номер' },
      { path: 'contractor.sro_cert.date', label: 'Выписка СРО, дата', kind: 'date' },
      { path: 'contractor.director.position', label: 'Должность руководителя', required: true },
      { path: 'contractor.director.fio', label: 'ФИО руководителя', required: true },
      { path: 'customer.name', label: 'Заказчик', required: true, wide: true },
      { path: 'customer.address', label: 'Адрес заказчика' },
      { path: 'customer.inn', label: 'ИНН заказчика' }
    ]
  },
  {
    key: 'survey',
    title: 'Обследование',
    fields: [
      { path: 'survey.period.from', label: 'Начало обследования', kind: 'month', required: true },
      { path: 'survey.period.to', label: 'Окончание обследования', kind: 'month', required: true },
      { path: 'survey.basis', label: 'Основание', wide: true },
      { path: 'survey.purpose', label: 'Цель обследования', kind: 'multiline', wide: true }
    ]
  },
  {
    key: 'targets',
    title: 'Перечень объектов обследования',
    basePath: 'survey.targets',
    titlePath: 'text',
    fields: [
      { path: 'text', label: 'Пункт перечня', required: true, wide: true },
      { path: 'if_needed', label: 'С пометкой «при необходимости»', kind: 'boolean' }
    ]
  },
  {
    key: 'climate',
    title: 'Климатические условия',
    fields: [
      { path: 'climate.region', label: 'Район строительства', required: true, wide: true },
      {
        path: 'climate.snow_district',
        label: 'Снеговой район',
        kind: 'select',
        required: true,
        options: districtOptions(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'])
      },
      {
        path: 'climate.wind_district',
        label: 'Ветровой район',
        kind: 'select',
        required: true,
        options: districtOptions(['Ia', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'])
      },
      { path: 'climate.snow_load.kpa', label: 'Снеговая нагрузка, кПа', kind: 'number', required: true },
      { path: 'climate.snow_load.kgf_m2', label: 'Снеговая нагрузка, кгс/м²', kind: 'number', required: true },
      { path: 'climate.wind_load.kpa', label: 'Ветровая нагрузка, кПа', kind: 'number', required: true },
      { path: 'climate.wind_load.kgf_m2', label: 'Ветровая нагрузка, кгс/м²', kind: 'number', required: true },
      { path: 'climate.sp_ref', label: 'Ссылка на НД (ключ справочника)' }
    ]
  },
  {
    key: 'building',
    title: 'Параметры здания',
    fields: [
      { path: 'building.floors', label: 'Этажей', kind: 'number', required: true },
      { path: 'building.entrances', label: 'Подъездов', kind: 'number' },
      { path: 'building.dims_axes.l', label: 'Длина в осях, м', kind: 'number', required: true },
      { path: 'building.dims_axes.w', label: 'Ширина в осях, м', kind: 'number', required: true },
      { path: 'building.dims_outer.l', label: 'Длина по наружному обмеру, м', kind: 'number' },
      { path: 'building.dims_outer.w', label: 'Ширина по наружному обмеру, м', kind: 'number' },
      { path: 'building.height', label: 'Высота здания, м', kind: 'number', required: true },
      { path: 'building.floor_height', label: 'Высота этажа, м', kind: 'number' },
      { path: 'building.basement.exists', label: 'Подвал', kind: 'boolean' },
      { path: 'building.basement.height', label: 'Высота подвала, м', kind: 'number' },
      { path: 'building.year_built', label: 'Год постройки', required: true },
      { path: 'building.year_project', label: 'Год проекта' },
      { path: 'building.project_type', label: 'Тип проекта', required: true },
      { path: 'building.plan_form', label: 'Форма в плане', required: true },
      { path: 'building.scheme_ref', label: 'Ссылка на схему' },
      { path: 'building.structural_type', label: 'Конструктивная схема', required: true, wide: true },
      { path: 'building.height_config', label: 'Конфигурация по высоте' },
      { path: 'building.reconstructions', label: 'Реконструкции и капремонты', kind: 'multiline', wide: true },
      { path: 'building.area_total', label: 'Площадь, м²', kind: 'number' },
      { path: 'building.volume', label: 'Строительный объём, м³', kind: 'number', required: true },
      {
        path: 'building.responsibility',
        label: 'Уровень ответственности',
        kind: 'select',
        required: true,
        options: districtOptions(['I', 'II', 'III'])
      },
      { path: 'building.fire_resistance', label: 'Степень огнестойкости' },
      { path: 'building.fire_class', label: 'Класс функциональной пожарной опасности' },
      { path: 'building.owner.name', label: 'Собственник', required: true, wide: true },
      { path: 'building.owner.address', label: 'Адрес собственника', wide: true },
      { path: 'building.passport_date', label: 'Дата составления паспорта', kind: 'date', required: true }
    ]
  },
  {
    key: 'engineering',
    title: 'Инженерное обеспечение (паспорт)',
    fields: [
      { path: 'building.engineering.heating', label: 'Отопление', wide: true },
      { path: 'building.engineering.ventilation', label: 'Вентиляция', wide: true },
      { path: 'building.engineering.conditioning', label: 'Кондиционирование', wide: true },
      { path: 'building.engineering.water', label: 'Водоснабжение', wide: true },
      { path: 'building.engineering.sewer', label: 'Водоотведение', wide: true },
      { path: 'building.engineering.process_pipes', label: 'Технологические трубопроводы', wide: true },
      { path: 'building.engineering.electro', label: 'Электроснабжение', wide: true },
      { path: 'building.engineering.fire_safety', label: 'Противопожарные системы', wide: true }
    ]
  },
  {
    key: 'materials',
    title: 'Материалы конструкций',
    fields: [
      { path: 'materials.load_bearing', label: 'Несущие конструкции', kind: 'multiline', wide: true },
      { path: 'materials.foundations', label: 'Фундаменты', kind: 'multiline', wide: true },
      { path: 'materials.walls', label: 'Стены', kind: 'multiline', wide: true },
      { path: 'materials.columns', label: 'Колонны', kind: 'multiline', wide: true },
      { path: 'materials.girders', label: 'Ригели', kind: 'multiline', wide: true },
      { path: 'materials.floors', label: 'Перекрытия', kind: 'multiline', wide: true },
      { path: 'materials.roof_structures', label: 'Несущие конструкции крыши', kind: 'multiline', wide: true },
      { path: 'materials.roofing', label: 'Кровля', kind: 'multiline', wide: true },
      { path: 'materials.partitions', label: 'Перегородки', kind: 'multiline', wide: true },
      { path: 'materials.floor_finish', label: 'Полы', kind: 'multiline', wide: true },
      { path: 'materials.stairs_flights', label: 'Лестничные марши', kind: 'multiline', wide: true },
      { path: 'materials.stairs_landings', label: 'Лестничные площадки', kind: 'multiline', wide: true },
      { path: 'materials.blind_area', label: 'Отмостка', kind: 'multiline', wide: true },
      { path: 'materials.balconies', label: 'Балконы', kind: 'multiline', wide: true },
      { path: 'materials.windows', label: 'Окна', kind: 'multiline', wide: true },
      { path: 'materials.doors', label: 'Двери', kind: 'multiline', wide: true }
    ]
  },
  {
    key: 'constructions',
    title: 'Конструкции',
    basePath: 'constructions',
    titlePath: 'title',
    photos: true,
    fields: [
      { path: 'title', label: 'Наименование', required: true },
      { path: 'key', label: 'Ключ конструкции', required: true },
      { path: 'load_bearing', label: 'Несущая конструкция', kind: 'boolean' },
      {
        path: 'description',
        label: 'Описание по результатам обследования',
        kind: 'multiline',
        required: true,
        wide: true
      },
      {
        path: 'category',
        label: 'Категория технического состояния',
        kind: 'select',
        options: categoryOptions,
        required: true
      },
      { path: 'wear_percent', label: 'Физический износ, %', kind: 'number' },
      { path: 'recommendation', label: 'Рекомендация', kind: 'multiline', required: true, wide: true },
      { path: 'ledger.location', label: 'Ведомость: расположение' },
      { path: 'ledger.drawing_sheets', label: 'Ведомость: листы чертежей' },
      { path: 'ledger.defects_text', label: 'Ведомость: дефекты и повреждения', kind: 'multiline', wide: true },
      { path: 'ledger.causes', label: 'Ведомость: причины', kind: 'multiselect', options: causeOptions, wide: true },
      { path: 'ledger.causes_text', label: 'Ведомость: причины, дополнение текстом', wide: true },
      { path: 'ledger.actions', label: 'Ведомость: рекомендуемые работы', kind: 'multiline', wide: true }
    ],
    nested: [{ path: 'defects', title: 'Дефекты', fields: defectFields }]
  },
  {
    key: 'systems',
    title: 'Инженерные системы',
    basePath: 'systems',
    titlePath: 'title',
    photos: true,
    fields: [
      { path: 'type', label: 'Система', kind: 'select', options: systemTypeOptions, required: true },
      { path: 'title', label: 'Наименование' },
      {
        path: 'narrative',
        label: 'Описание по результатам обследования',
        kind: 'multiline',
        required: true,
        wide: true
      },
      {
        path: 'category',
        label: 'Категория технического состояния',
        kind: 'select',
        options: categoryOptions,
        required: true
      },
      { path: 'wear_percent', label: 'Физический износ, %', kind: 'number' },
      { path: 'recommendations', label: 'Рекомендации', kind: 'multiline', required: true, wide: true }
    ],
    nested: [
      { path: 'defects', title: 'Дефекты', fields: defectFields },
      {
        path: 'params',
        title: 'Параметры системы',
        fields: [
          { path: 'label', label: 'Параметр', required: true },
          { path: 'value', label: 'Значение', required: true }
        ]
      }
    ]
  },
  {
    key: 'photos',
    title: 'Фотоматериалы',
    basePath: 'photos',
    titlePath: 'caption',
    thumbnail: true,
    fields: [
      { path: 'id', label: 'Номер фото', kind: 'number', required: true },
      { path: 'element_key', label: 'Ключ элемента' },
      { path: 'asset_id', label: 'Файл (asset id)', required: true, wide: true },
      { path: 'caption', label: 'Подпись', kind: 'multiline', required: true, wide: true }
    ]
  },
  {
    key: 'overall',
    title: 'Итог обследования',
    fields: [
      {
        path: 'overall.category',
        label: 'Категория технического состояния объекта',
        kind: 'select',
        options: categoryOptions,
        required: true
      },
      { path: 'overall.mech_safety', label: 'Механическая безопасность обеспечена', kind: 'boolean', required: true },
      { path: 'overall.repairability', label: 'Здание подлежит восстановлению', kind: 'boolean', required: true },
      { path: 'overall.causes', label: 'Причины дефектов', kind: 'multiselect', options: causeOptions, wide: true },
      { path: 'overall.causes_text', label: 'Причины, дополнение текстом', kind: 'multiline', wide: true },
      { path: 'overall.hazard_impact', label: 'Влияние на безопасность', kind: 'multiline', wide: true },
      { path: 'overall.wear_total', label: 'Физический износ здания, %', kind: 'number' },
      { path: 'overall.conclusion', label: 'Вывод', kind: 'multiline', wide: true }
    ]
  }
]
