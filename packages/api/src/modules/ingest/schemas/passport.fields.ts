export type PassportValueKind = 'text' | 'integer' | 'number' | 'boolean' | 'date' | 'enum' | 'load'

export interface PassportFieldSpec {
  /** Номер строки паспорта здания; у климатических данных строки паспорта нет. */
  row?: string
  label: string
  kind: PassportValueKind
  /** Допустимые значения для kind: 'enum' — модель выбирает только из них. */
  values?: readonly string[]
  unit?: string
}

/**
 * Номенклатура паспорта здания (§4.1 спецификации; тот же порядок строк, что в PASSPORT_ROWS
 * сервиса doc-render). Ключ — путь значения в датасете: сборка датасета кладёт значение
 * ровно по этому пути, поэтому список закрыт и модель не может изобрести свой путь.
 *
 * Не извлекаются: строка 3 «Организация, составившая паспорт» (в заключении это организация-
 * исполнитель обследования, а не данные здания), строка 34 (заголовок), 35 (свод категорий —
 * вычисляется), 36 (наиболее опасное воздействие — вывод эксперта), 37–43 (фиксированные).
 * Климатические поля строками паспорта не являются, но нормализация нагрузок (кПа и кгс/м²)
 * нужна там же, где читаются числа проектных данных.
 */
export const PASSPORT_FIELDS: Record<string, PassportFieldSpec> = {
  'object.address': { row: '1', label: 'Адрес', kind: 'text' },
  'building.passport_date': { row: '2', label: 'Дата составления паспорта', kind: 'date' },
  'object.type_name': { row: '4', label: 'Назначение объекта', kind: 'text' },
  'building.project_type': { row: '5', label: 'Тип проекта', kind: 'text' },
  'building.floors': { row: '6', label: 'Число этажей', kind: 'integer' },
  'building.owner.name': { row: '7', label: 'Собственник объекта', kind: 'text' },
  'building.owner.address': { row: '8', label: 'Адрес собственника', kind: 'text' },
  'building.responsibility': {
    row: '9',
    label: 'Уровень ответственности',
    kind: 'enum',
    values: ['I', 'II', 'III']
  },
  'building.year_built': { row: '10', label: 'Год ввода в эксплуатацию', kind: 'text' },
  'building.structural_type': { row: '11', label: 'Конструктивный тип объекта', kind: 'text' },
  'building.plan_form': { row: '12', label: 'Форма объекта в плане', kind: 'text' },
  'building.scheme_ref': { row: '13', label: 'Схема объекта', kind: 'text' },
  'building.year_project': { row: '14', label: 'Год разработки проекта', kind: 'text' },
  'building.basement.exists': { row: '15', label: 'Наличие подвала', kind: 'boolean' },
  'building.basement.height': { row: '15', label: 'Высота подвала', kind: 'number', unit: 'м' },
  'building.height_config': { row: '16', label: 'Конфигурация объекта по высоте', kind: 'text' },
  'building.reconstructions': { row: '17', label: 'Сведения о реконструкциях', kind: 'text' },
  'building.height': { row: '18', label: 'Высота объекта', kind: 'number', unit: 'м' },
  'building.dims_axes.l': { row: '19', label: 'Длина объекта в осях', kind: 'number', unit: 'м' },
  'building.dims_axes.w': { row: '20', label: 'Ширина объекта в осях', kind: 'number', unit: 'м' },
  'building.volume': { row: '21', label: 'Строительный объём', kind: 'number', unit: 'м³' },
  'materials.load_bearing': { row: '22', label: 'Несущие конструкции', kind: 'text' },
  'materials.foundations': { row: '23', label: 'Фундаменты', kind: 'text' },
  'materials.columns': { row: '24', label: 'Колонны', kind: 'text' },
  'materials.girders': { row: '25', label: 'Ригели', kind: 'text' },
  'materials.floors': { row: '26', label: 'Перекрытия', kind: 'text' },
  'materials.roofing': { row: '27', label: 'Кровля', kind: 'text' },
  'materials.roof_structures': { row: '28', label: 'Несущие конструкции покрытия', kind: 'text' },
  'materials.walls': { row: '29', label: 'Стены', kind: 'text' },
  'materials.partitions': { row: '30', label: 'Перегородки', kind: 'text' },
  'materials.floor_finish': { row: '31', label: 'Полы', kind: 'text' },
  'materials.stairs_flights': { row: '32', label: 'Лестницы (марши)', kind: 'text' },
  'materials.stairs_landings': { row: '33', label: 'Лестницы (площадки)', kind: 'text' },
  'building.engineering.heating': { row: '34.1', label: 'Отопление', kind: 'text' },
  'building.engineering.ventilation': { row: '34.2', label: 'Вентиляция', kind: 'text' },
  'building.engineering.conditioning': { row: '34.3', label: 'Кондиционирование', kind: 'text' },
  'building.engineering.water': { row: '34.4', label: 'Водоснабжение', kind: 'text' },
  'building.engineering.sewer': { row: '34.5', label: 'Канализация', kind: 'text' },
  'building.engineering.process_pipes': { row: '34.6', label: 'Технологические трубопроводы', kind: 'text' },
  'building.engineering.electro': { row: '34.7', label: 'Электроснабжение', kind: 'text' },
  'building.engineering.fire_safety': { row: '34.8', label: 'Противопожарная безопасность', kind: 'text' },
  'climate.region': { label: 'Район строительства', kind: 'text' },
  'climate.snow_district': {
    label: 'Снеговой район',
    kind: 'enum',
    values: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
  },
  'climate.snow_load': { label: 'Снеговая нагрузка', kind: 'load' },
  'climate.wind_district': {
    label: 'Ветровой район',
    kind: 'enum',
    values: ['Ia', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
  },
  'climate.wind_load': { label: 'Ветровая нагрузка', kind: 'load' }
}

/** Номенклатура в виде, в котором уезжает в промпт: закрытый список полей со всеми ограничениями. */
export const PASSPORT_FIELD_SPECS = Object.entries(PASSPORT_FIELDS).map(([path, spec]) => ({ path, ...spec }))
