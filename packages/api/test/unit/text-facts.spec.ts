import type { TextExtraction } from '../../src/modules/ingest/schemas/llm-output.schemas'
import { conflictFinding, dropUnquotedFacts, mergeChunkResults, splitIntoChunks } from '../../src/modules/ingest/text-facts'

function fact(value: unknown, quote: string, confidence = 0.9) {
  return { value, confidence, quote } as TextExtraction['facts'][string]
}

function chunk(facts: TextExtraction['facts'], conflicts: TextExtraction['conflicts'] = []): TextExtraction {
  return { facts, conflicts }
}

describe('Text document facts', () => {
  test('lines are packed up to the limit and never cut in the middle', () => {
    const text = ['первая строка', 'вторая строка', 'третья строка'].join('\n')
    const chunks = splitIntoChunks(text, 30)

    expect(chunks).toEqual(['первая строка\nвторая строка', 'третья строка'])
    expect(chunks.every(part => part.length <= 30)).toBe(true)
  })

  test('a line longer than the limit is not dropped', () => {
    const long = 'а'.repeat(50)

    expect(splitIntoChunks(long, 30)).toEqual([long])
  })

  test('an empty document produces no chunks', () => {
    expect(splitIntoChunks('\n\n  \n')).toEqual([])
  })

  test('facts from several chunks merge into one flat map', () => {
    const merged = mergeChunkResults([
      chunk({ 'object.address': fact('г. Лисичанск, ул. Маресьева, д. 1', 'по адресу: г. Лисичанск, ул. Маресьева, д. 1') }),
      chunk({ 'building.floors': fact(5, 'Здание пятиэтажное') })
    ])

    expect(Object.keys(merged.facts).sort()).toEqual(['building.floors', 'object.address'])
    expect(merged.conflicts).toEqual([])
  })

  test('facts without a value are not carried into the dataset', () => {
    const merged = mergeChunkResults([chunk({ 'building.floors': fact(null, 'этажность не установлена') })])

    expect(merged.facts).toEqual({})
  })

  test('the same value written differently is not a contradiction', () => {
    const merged = mergeChunkResults([
      chunk({ 'materials.walls': fact('Крупнопанельные железобетонные', 'Стены — Крупнопанельные железобетонные') }),
      chunk({ 'materials.walls': fact('крупнопанельные  железобетонные ', 'стены крупнопанельные  железобетонные ') })
    ])

    expect(merged.conflicts).toEqual([])
    expect(merged.facts['materials.walls'].value).toBe('Крупнопанельные железобетонные')
  })

  test('different values across chunks become a conflict and leave the dataset empty', () => {
    const merged = mergeChunkResults([
      chunk({ 'building.year_built': fact('1967', 'год постройки — 1967') }),
      chunk({ 'building.year_built': fact('1971', 'жилой дом 1971 года постройки') })
    ])

    expect(merged.facts['building.year_built']).toBeUndefined()
    expect(merged.conflicts).toEqual([
      {
        path: 'building.year_built',
        variants: [
          { value: '1967', quote: 'год постройки — 1967' },
          { value: '1971', quote: 'жилой дом 1971 года постройки' }
        ]
      }
    ])
  })

  test('a contradiction reported by the model wins over a later fact for the same path', () => {
    const merged = mergeChunkResults([
      chunk({}, [
        {
          path: 'building.floors',
          variants: [
            { value: 5, quote: 'здание пятиэтажное' },
            { value: 9, quote: 'девятиэтажный жилой дом' }
          ]
        }
      ]),
      chunk({ 'building.floors': fact(5, 'пятиэтажное здание') })
    ])

    expect(merged.facts['building.floors']).toBeUndefined()
    expect(merged.conflicts).toHaveLength(1)
  })

  test('a third reading is added to an existing conflict instead of a second entry', () => {
    const merged = mergeChunkResults([
      chunk({ 'building.year_built': fact('1967', 'постройки 1967') }),
      chunk({ 'building.year_built': fact('1971', 'дом 1971 года') }),
      chunk({ 'building.year_built': fact('1975', 'построен в 1975') })
    ])

    expect(merged.conflicts).toHaveLength(1)
    expect(merged.conflicts[0].variants.map(variant => variant.value)).toEqual(['1967', '1971', '1975'])
  })

  test('a single-variant conflict is dropped instead of becoming a finding', () => {
    // Так живая модель сбрасывает то, что не решилась записать фактом (замерено на ТЗК:
    // в building.year_built уезжали сроки проведения работ). В датасет оно не попало,
    // и «противоречие» с самим собой инженеру показывать незачем.
    const merged = mergeChunkResults([
      chunk({}, [{ path: 'building.year_built', variants: [{ value: 'Декабрь 2025 г. – январь 2026 г.', quote: 'Декабрь 2025г. – январь 2026 г.' }] }])
    ])

    expect(merged.conflicts).toEqual([])
    expect(merged.facts).toEqual({})
  })

  test('a single-variant conflict still blocks a differing fact from a later chunk', () => {
    const merged = mergeChunkResults([
      chunk({}, [{ path: 'building.floors', variants: [{ value: 5, quote: 'пятиэтажное' }] }]),
      chunk({ 'building.floors': fact(9, 'девятиэтажный дом') })
    ])

    expect(merged.facts['building.floors']).toBeUndefined()
    expect(merged.conflicts[0].variants.map(variant => variant.value)).toEqual([5, 9])
  })

  test('a fact whose quote is not in the text is dropped with a warning', () => {
    // Настоящая склейка живой модели: в документе «Высота жилых этажей составляет 2,81 м
    // (...), технического подполья – 1,8 м», а цитата собрана через многоточие.
    const source = 'Высота жилых этажей составляет 2,81 м (1-й этаж отм. +0,000), технического подполья – 1,8 м.'
    const verified = dropUnquotedFacts(
      chunk({ 'building.basement.height': fact(1.8, 'высоты ... технического подполья – 1,8 м') }),
      source
    )

    expect(verified.facts).toEqual({})
    expect(verified.findings).toHaveLength(1)
    expect(verified.findings[0].path).toBe('building.basement.height')
    expect(verified.findings[0].severity).toBe('warn')
    expect(verified.findings[0].issue).toContain('1.8')
  })

  test('a verbatim quote survives a different case and spacing', () => {
    const source = 'Здание   пятиэтажное,\nтрёхсекционное'
    const verified = dropUnquotedFacts(chunk({ 'building.floors': fact(5, 'здание пятиэтажное') }), source)

    expect(verified.facts['building.floors'].value).toBe(5)
    expect(verified.findings).toEqual([])
  })

  test('a conflict becomes a warning that names both readings', () => {
    const finding = conflictFinding({
      path: 'building.year_built',
      variants: [
        { value: '1967', quote: 'год постройки — 1967' },
        { value: '1971', quote: 'жилой дом 1971 года постройки' }
      ]
    })

    expect(finding.severity).toBe('warn')
    expect(finding.path).toBe('building.year_built')
    expect(finding.issue).toContain('1967')
    expect(finding.issue).toContain('1971')
  })
})
