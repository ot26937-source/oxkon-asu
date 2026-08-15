import { findUncoveredDefects } from '../../src/modules/drafting/defect-coverage'
import { findForeignNormRefs } from '../../src/modules/drafting/norm-refs'
import { buildSectionInput } from '../../src/modules/drafting/section-input'

const norms = [
  { key: 'gost_31937', designation: 'ГОСТ 31937-2024', title: 'Здания и сооружения' },
  { key: 'sp_13_102', designation: 'СП 13-102-2003', title: 'Правила обследования' }
]

const dataset = {
  object: { type_name: 'Многоквартирный жилой дом' },
  materials: { foundations: 'Ленточные бутобетонные, глубина заложения 1,8 м', walls: 'Кирпич М100, 510 мм' }
}

const foundations = {
  key: 'foundations',
  title: 'Фундаменты',
  load_bearing: true,
  defects: [{ text: 'Выветривание раствора бутовой кладки на глубину до 15 мм', cause: 'atmospheric_impact' }]
}

describe('buildSectionInput', () => {
  test('описание пишется по строкам паспорта, рекомендация — по дефектам, источники не смешиваются', () => {
    const description = buildSectionInput(dataset, foundations, 'description', norms)
    const recommendation = buildSectionInput(dataset, foundations, 'recommendation', norms)

    expect(description).toEqual({
      input: {
        kind: 'description',
        object_type: 'Многоквартирный жилой дом',
        element: {
          title: 'Фундаменты',
          load_bearing: true,
          facts: [{ label: 'Фундаменты', value: 'Ленточные бутобетонные, глубина заложения 1,8 м' }]
        },
        norms
      }
    })

    // В рекомендацию не уезжают ни размеры паспорта, ни материалы: только дефекты.
    expect(recommendation).toEqual({
      input: {
        kind: 'recommendation',
        object_type: 'Многоквартирный жилой дом',
        element: {
          title: 'Фундаменты',
          defects: ['Выветривание раствора бутовой кладки на глубину до 15 мм']
        },
        norms
      }
    })
  })

  test('нет дефектов — рекомендация не пишется, а не выдумывается', () => {
    expect(buildSectionInput(dataset, { ...foundations, defects: [] }, 'recommendation', norms)).toEqual({
      refusal: 'дефекты не выявлены: устранять нечего'
    })
    expect(buildSectionInput(dataset, { key: 'foundations', title: 'Фундаменты' }, 'recommendation', norms)).toEqual({
      refusal: 'дефекты не выявлены: устранять нечего'
    })
  })

  test('нет сведений об устройстве конструкции — отказ вместо сочинения', () => {
    // Строки паспорта пусты.
    expect(buildSectionInput({ materials: {} }, foundations, 'description', norms)).toEqual({
      refusal: 'нет проверенных сведений об устройстве конструкции'
    })

    // Конструкции нет в карте строк паспорта (цоколь): описывать её нечем.
    expect(buildSectionInput(dataset, { key: 'plinth', title: 'Цоколь' }, 'description', norms)).toEqual({
      refusal: 'нет проверенных сведений об устройстве конструкции'
    })
  })
})

describe('buildSectionInput: одна строка паспорта на несколько конструкций', () => {
  const external = { key: 'walls_external', title: 'Наружные стены' }
  const internal = { key: 'walls_internal', title: 'Внутренние несущие стены' }

  const both = {
    materials: {
      walls: 'Наружные — кирпич керамический М100, толщина 510 мм; внутренние несущие — толщина 380 мм',
      load_bearing: 'Продольные наружные и внутренние кирпичные стены, сборные железобетонные плиты перекрытий'
    },
    constructions: [external, internal]
  }

  test('строка «Стены» описывает обе стеновые конструкции — описание не пишется ни по одной', () => {
    const refusal = {
      refusal:
        'строка паспорта «Стены» описывает несколько конструкций сразу: ' +
        'часть, относящуюся к этой конструкции, внесите в materials.walls_external'
    }

    // Раньше обе конструкции получали одну и ту же строку — и оба описания выходили копипастой.
    expect(buildSectionInput(both, external, 'description', norms)).toEqual(refusal)
    expect(buildSectionInput(both, internal, 'description', norms)).toEqual({
      refusal: refusal.refusal.replace('walls_external', 'walls_internal')
    })
  })

  test('запись инженера по конструкции важнее общей строки паспорта', () => {
    const split = {
      ...both,
      materials: { ...both.materials, walls_internal: 'Кирпич керамический М100, толщина 380 мм, оштукатурены' }
    }

    expect(buildSectionInput(split, internal, 'description', norms)).toEqual({
      input: {
        kind: 'description',
        element: {
          title: 'Внутренние несущие стены',
          facts: [{ label: 'Внутренние несущие стены', value: 'Кирпич керамический М100, толщина 380 мм, оштукатурены' }]
        },
        norms
      }
    })

    // Соседняя конструкция своей записи не получила: её описание по-прежнему не пишется.
    expect(buildSectionInput(split, external, 'description', norms)).toHaveProperty('refusal')
  })

  test('единственная в датасете конструкция получает строку паспорта целиком', () => {
    const alone = { ...both, constructions: [external] }

    expect(buildSectionInput(alone, external, 'description', norms)).toEqual({
      input: {
        kind: 'description',
        element: { title: 'Наружные стены', facts: [{ label: 'Стены', value: both.materials.walls }] },
        norms
      }
    })
  })
})

describe('findUncoveredDefects', () => {
  test('дефект, предмет которого назван в рекомендации, покрыт — падежи роли не играют', () => {
    const text =
      'Необходимо выполнить расчистку и перекладку разрушенных участков кладки, инъектирование трещин, ' +
      'восстановление расшивки швов и организованного водоотвода.'

    expect(
      findUncoveredDefects(text, [
        'Выветривание раствора горизонтальных и вертикальных швов на глубину до 20 мм',
        'Вертикальная трещина в кладке наружной стены раскрытием до 4 мм'
      ])
    ).toEqual([])
  })

  test('дефект, о котором в рекомендации нет ни слова, возвращается инженеру', () => {
    expect(
      findUncoveredDefects('Необходимо выполнить полную замену кровельного покрытия.', [
        'Разрушение и смещение асбестоцементных листов кровельного покрытия',
        'Многочисленные протечки в чердачное помещение'
      ])
    ).toEqual(['Многочисленные протечки в чердачное помещение'])
  })

  test('общие слова покрытием не считаются', () => {
    // «участках», «конструкции», «выполнить» есть почти в каждой рекомендации.
    expect(
      findUncoveredDefects('Необходимо выполнить ремонт конструкции на отдельных участках.', [
        'Гниль стропильных ног и мауэрлата на участках протяжённостью около 12 м'
      ])
    ).toEqual(['Гниль стропильных ног и мауэрлата на участках протяжённостью около 12 м'])
  })
})

describe('findForeignNormRefs', () => {
  const allowed = norms.map(norm => norm.designation)

  test('обозначения справочника пропускаются, посторонние возвращаются', () => {
    expect(findForeignNormRefs('Согласно ГОСТ 31937-2024 и СП 13-102-2003 работы выполнены.', allowed)).toEqual([])
    expect(findForeignNormRefs('Отмостка устроена по СНиП 2.02.01-83 и СП 82.13330.2016.', allowed)).toEqual([
      'СНиП 2.02.01-83',
      'СП 82.13330.2016'
    ])
  })

  test('точка в конце предложения и пробел внутри обозначения ссылку не меняют', () => {
    expect(findForeignNormRefs('Работы ведутся по СП13-102-2003.', allowed)).toEqual([])
    expect(findForeignNormRefs('Обследование по ГОСТ 31937-2011.', allowed)).toEqual(['ГОСТ 31937-2011'])
  })

  test('слово без номера ссылкой не считается', () => {
    expect(findForeignNormRefs('Требования СП и ГОСТ соблюдены.', allowed)).toEqual([])
  })
})
