import { applyMergePatch, mergePatchPaths } from '../../src/common/json-merge-patch'

describe('JSON merge patch', () => {
  test('merges objects by key and deletes keys given null', () => {
    const target = {
      object: { address: 'ул. Героев Сталинграда, д. 10', full_name: 'Многоквартирный жилой дом' },
      building: { floors: 4 }
    }

    const result = applyMergePatch(target, {
      object: { address: 'ул. Маресьева, д. 1', full_name: null },
      climate: { region: 'ЛНР' }
    })

    expect(result).toEqual({
      object: { address: 'ул. Маресьева, д. 1' },
      building: { floors: 4 },
      climate: { region: 'ЛНР' }
    })

    // Исходный документ не мутируется: версия датасета неизменна.
    expect(target.object.full_name).toBe('Многоквартирный жилой дом')
  })

  test('replaces arrays and scalars wholesale', () => {
    expect(applyMergePatch({ photos: [{ id: 1 }, { id: 2 }] }, { photos: [{ id: 7 }] })).toEqual({
      photos: [{ id: 7 }]
    })

    expect(applyMergePatch({ building: { floors: 4 } }, { building: 'нет данных' })).toEqual({
      building: 'нет данных'
    })
  })

  test('reports assigned and removed paths', () => {
    const { assigned, removed } = mergePatchPaths({
      object: { address: 'ул. Маресьева, д. 1', full_name: null },
      constructions: [{ key: 'foundations' }],
      overall: { category: 'emergency' }
    })

    expect(assigned).toEqual(['object.address', 'constructions', 'overall.category'])
    expect(removed).toEqual(['object.full_name'])
  })
})
