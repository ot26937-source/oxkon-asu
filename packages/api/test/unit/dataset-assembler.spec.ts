import { assembleDataset, conflictFinding } from '../../src/modules/dataset/dataset.assembler'
import type { ExtractionResultEntity } from '../../src/modules/ingest/entities/extraction-result.entity'
import type { MediaAssetEntity } from '../../src/modules/media/entities/media-asset.entity'

const asset = (id: string, originalName = 'IMG.JPG') => ({ id, originalName }) as MediaAssetEntity

const passportField = (value: unknown, quote: string) => ({ value, confidence: 0.9, page: 1, quote })

const extraction = (overrides: Partial<ExtractionResultEntity>) =>
  ({
    id: 'x',
    assetId: 'a1',
    buildingId: 'b1',
    type: 'defect_extraction',
    payload: {},
    reviewedPayload: null,
    confidence: null,
    reviewedBy: null,
    findings: null,
    ...overrides
  }) as ExtractionResultEntity

describe('assembleDataset', () => {
  test('builds photos and constructions with provenance on every value', () => {
    const extractions = [
      extraction({
        id: 'c1',
        assetId: 'a1',
        type: 'media_classification',
        payload: { type: 'defect_photo', element_key: 'facade_walls', quality: 'ok', reason: 'трещина' }
      }),
      extraction({
        id: 'd1',
        assetId: 'a1',
        type: 'defect_extraction',
        confidence: 0.7,
        payload: {
          element_key: 'facade_walls',
          caption: 'Вертикальная трещина в кладке наружной стены',
          not_visible: false,
          defects: [{ text: 'Трещина раскрытием до 4 мм', cause_hypothesis: 'atmospheric', confidence: 0.8 }]
        }
      }),
      extraction({
        id: 'c2',
        assetId: 'a2',
        type: 'media_classification',
        payload: { type: 'general_view', element_key: null, quality: 'ok', reason: 'Общий вид дома' }
      })
    ]

    const { data, provenance } = assembleDataset(extractions, [asset('a1'), asset('a2')])

    expect(data.photos).toEqual([
      {
        id: 1,
        asset_id: 'a1',
        caption: 'Вертикальная трещина в кладке наружной стены',
        element_key: 'walls_external'
      },
      { id: 2, asset_id: 'a2', caption: 'Общий вид дома' }
    ])

    expect(data.constructions).toEqual([
      {
        key: 'walls_external',
        title: 'Наружные стены',
        load_bearing: true,
        defects: [{ text: 'Трещина раскрытием до 4 мм', cause: 'atmospheric_impact' }],
        photo_ids: [1]
      }
    ])

    expect(provenance['constructions[0].defects[0]']).toEqual({
      method: 'llm',
      assetId: 'a1',
      extractionId: 'd1',
      confidence: 0.8
    })
    expect(provenance['photos[1].caption']).toMatchObject({ method: 'llm', assetId: 'a2', extractionId: 'c2' })

    // Категорию и описание конструкции LLM не заполняет — это работа инженера.
    expect(Object.keys(provenance).filter(path => path.endsWith('.category'))).toEqual([])
  })

  test('writes passport fields by path but never categories or verdicts', () => {
    const passport = extraction({
      id: 'p1',
      assetId: 'a3',
      type: 'passport_extraction',
      payload: {
        'object.address': { value: 'г. Лисичанск, ул. Героев Сталинграда, д. 10', confidence: 0.95, quote: 'Адрес: …' },
        'building.floors': { value: 4, confidence: 0.9 },
        'overall.category': { value: 'emergency', confidence: 0.4 },
        'constructions[0].category': { value: 'emergency', confidence: 0.4 },
        'building.volume': { confidence: 0.2 }
      }
    })

    const { data, provenance } = assembleDataset([passport], [])

    expect(data).toEqual({
      object: { address: 'г. Лисичанск, ул. Героев Сталинграда, д. 10' },
      building: { floors: 4 }
    })
    expect(provenance['object.address']).toEqual({
      method: 'llm',
      assetId: 'a3',
      extractionId: 'p1',
      confidence: 0.95,
      quote: 'Адрес: …'
    })
    expect(provenance['overall.category']).toBeUndefined()
    expect(provenance['constructions[0].category']).toBeUndefined()
  })

  test('prefers the engineer edit over the raw LLM payload', () => {
    const edited = extraction({
      id: 'd2',
      assetId: 'a1',
      payload: { element_key: 'roof_covering', caption: 'Ответ LLM', not_visible: false, defects: [] },
      reviewedPayload: {
        element_key: 'roof_covering',
        caption: 'Кровельное покрытие, разрушение шифера',
        not_visible: false,
        defects: [{ text: 'Разрушение асбестоцементных листов' }]
      }
    })

    const { data } = assembleDataset([edited], [asset('a1')])

    expect(data.photos).toEqual([
      { id: 1, asset_id: 'a1', caption: 'Кровельное покрытие, разрушение шифера', element_key: 'roofing' }
    ])
    expect(data.constructions).toMatchObject([{ defects: [{ text: 'Разрушение асбестоцементных листов' }] }])
  })

  test('collects engineering system defects into systems[] instead of dropping them', () => {
    // Кадр обхода помещений: дефект отнесён к инженерным системам, конструкции для него нет.
    const extractions = [
      extraction({
        id: 'c5',
        assetId: 'a6',
        type: 'media_classification',
        payload: { type: 'defect_photo', element_key: 'engineering_systems', quality: 'ok', reason: 'трубопровод' }
      }),
      extraction({
        id: 'd3',
        assetId: 'a6',
        type: 'defect_extraction',
        confidence: 0.6,
        payload: {
          element_key: 'engineering_systems',
          caption: 'Трубопровод отопления в подвале',
          not_visible: false,
          defects: [
            { text: 'Коррозия трубопровода на участке длиной около 2 м', cause_hypothesis: 'atmospheric', confidence: 0.7 },
            { text: 'Отсутствие тепловой изоляции магистрали', confidence: 0.6 }
          ]
        }
      })
    ]

    const { data, provenance } = assembleDataset(extractions, [asset('a6', 'frame-00007.jpg')])

    expect(data.systems).toEqual([
      {
        defects: [
          { text: 'Коррозия трубопровода на участке длиной около 2 м', cause: 'atmospheric_impact' },
          { text: 'Отсутствие тепловой изоляции магистрали' }
        ],
        photo_ids: [1]
      }
    ])
    expect(data.constructions).toBeUndefined()

    expect(provenance['systems[0].defects[0]']).toEqual({
      method: 'llm',
      assetId: 'a6',
      extractionId: 'd3',
      confidence: 0.7
    })
    expect(provenance['systems[0].photo_ids']).toMatchObject({ method: 'llm', assetId: 'a6', extractionId: 'd3' })

    // Тип системы, категория и рекомендации — работа инженера: модель их не назначает.
    expect(Object.keys(provenance).filter(path => path.startsWith('systems[0].type'))).toEqual([])
    expect((data.systems as Record<string, unknown>[])[0].category).toBeUndefined()
  })

  test('does not resolve a value silently when two extractions disagree on the same path', () => {
    const first = extraction({
      id: 'p2',
      assetId: 'a7',
      type: 'passport_extraction',
      payload: {
        'building.floors': passportField(2, 'Число этажей: 2'),
        'object.address': passportField('ул. Маресьева, д. 1', 'Адрес: ул. Маресьева, д. 1')
      }
    })

    const second = extraction({
      id: 'p3',
      assetId: 'a8',
      type: 'passport_extraction',
      payload: {
        'building.floors': passportField(3, 'здание в три этажа'),
        // То же значение другими словами расхождением не считается.
        'object.address': passportField('ул. Маресьева,  д. 1 ', 'Объект: ул. Маресьева, д. 1')
      }
    })

    const { data, provenance, conflicts } = assembleDataset(
      [first, second],
      [asset('a7', 'passport.pdf'), asset('a8', 'opisanie.docx')]
    )

    // Расхождение не разрешается молча: значения в датасете нет вовсе.
    expect(data.building).toBeUndefined()
    expect(provenance['building.floors']).toBeUndefined()
    expect(data.object).toEqual({ address: 'ул. Маресьева,  д. 1 ' })

    expect(conflicts).toEqual([
      {
        path: 'building.floors',
        variants: [
          { value: 2, quote: 'Число этажей: 2', source: 'passport.pdf', extractionId: 'p2' },
          { value: 3, quote: 'здание в три этажа', source: 'opisanie.docx', extractionId: 'p3' }
        ]
      }
    ])

    const finding = conflictFinding(conflicts[0])

    expect(finding.severity).toBe('warn')
    expect(finding.path).toBe('building.floors')
    expect(finding.issue).toContain('passport.pdf')
    expect(finding.issue).toContain('Число этажей: 2')
    expect(finding.issue).toContain('opisanie.docx')
    expect(finding.issue).toContain('здание в три этажа')
  })

  test('keeps scans and irrelevant frames out of the photo appendix', () => {
    const extractions = [
      extraction({
        id: 'c3',
        assetId: 'a4',
        type: 'media_classification',
        payload: { type: 'document_scan', element_key: null, quality: 'ok', reason: 'скан документа' }
      }),
      extraction({
        id: 'c4',
        assetId: 'a5',
        type: 'media_classification',
        payload: { type: 'irrelevant', element_key: null, quality: 'blurry', reason: 'смазано' }
      })
    ]

    const { data } = assembleDataset(extractions, [asset('a4'), asset('a5')])

    expect(data.photos).toBeUndefined()
    expect(data.constructions).toBeUndefined()
  })
})
