import type { EntityManager } from 'typeorm'

import { CreateBuildingCommand } from '../../src/modules/building-passport/commands/impl/create-building.command'
import { CreateBuildingHandler } from '../../src/modules/building-passport/commands/handlers/create-building.handler'

describe('CreateBuildingHandler', () => {
  test('creates building passport graph in a single transaction', async () => {
    const manager: Partial<EntityManager> = {}

    const createSpy = jest.fn((_entity: unknown, data: unknown) => ({ ...(data as Record<string, unknown>) }))

    const saveSpy = jest.fn(async (entityOrEntities: unknown) => {
      if (Array.isArray(entityOrEntities)) {
        return entityOrEntities
      }

      const entity = entityOrEntities as Record<string, unknown>

      if (entity.parameterName && entity.parameterValue) {
        return { id: 'd1', ...entity }
      }

      if (entity.systemType && entity.wearPercent !== undefined) {
        return { id: 's1', ...entity }
      }

      if (entity.wearPercent !== undefined && entity.yearBuilt) {
        return { id: 'b1', ...entity }
      }

      if (entity.region && entity.city) {
        return { id: 'a1', ...entity }
      }

      if (entity.wearPercent !== undefined && entity.description !== undefined) {
        return { id: 'e1', ...entity }
      }

      return { id: 'x1', ...entity }
    })

    manager.create = createSpy as unknown as EntityManager['create']
    manager.save = saveSpy as unknown as EntityManager['save']
    manager.findOneByOrFail = jest.fn(async (_entity: unknown, where: unknown) => ({
      id: (where as Record<string, string>).id
    })) as unknown as EntityManager['findOneByOrFail']

    const dataSource = {
      transaction: jest.fn(async (fn: (m: EntityManager) => Promise<unknown>) => fn(manager as EntityManager))
    }

    const handler = new CreateBuildingHandler(dataSource as never)

    const command = new CreateBuildingCommand({
      address: {
        region: 'Московская область',
        city: 'Балашиха',
        street: 'мкр. 1 Мая',
        house: '1',
        oktmo: '46704000001',
        postalCode: '143900'
      },
      cadastralNumber: '50:15:0000000:79277',
      yearBuilt: 1963,
      yearCommissioned: 1963,
      floors: 4,
      undergroundFloors: 1,
      buildingType: 'Многоквартирный дом',
      series: '121',
      isEmergency: false,
      conditionState: 'Исправный',
      wearPercent: 48,
      wearDate: '2023-04-06',
      entrances: 4,
      apartments: 80,
      balconies: 64,
      accessibleEnvironment: false,
      culturalHeritage: false,
      notes: 'test',
      managementCompanyId: 'c1',
      area: {
        totalArea: 100,
        residentialArea: 90,
        nonResidentialArea: 10,
        commonArea: 5,
        landArea: 1
      },
      systems: [
        {
          typeId: 't1',
          systemType: 'Центральная',
          inputsCount: 1,
          wearPercent: 54,
          details: [{ parameterName: 'material_network', parameterValue: { material: 'Сталь' } }]
        }
      ],
      elements: [
        {
          typeId: 'et1',
          wearPercent: 42,
          material: 'ЖБ',
          description: 'Панели',
          details: [{ parameterName: 'roof_form', parameterValue: { form: 'Двускатная' } }]
        }
      ]
    } as never)

    const building = await handler.execute(command)

    expect(dataSource.transaction).toHaveBeenCalledTimes(1)
    expect(building.id).toBe('b1')

    const systemDetailCreateCalls = createSpy.mock.calls.filter(
      call => call[0] && (call[0] as any).name === 'SystemDetailEntity'
    )

    expect(systemDetailCreateCalls.length).toBe(1)
    expect(systemDetailCreateCalls[0][1]).toMatchObject({
      engineeringSystemId: 's1'
    })

    const structureDetailCreateCalls = createSpy.mock.calls.filter(
      call => call[0] && (call[0] as any).name === 'StructureDetailEntity'
    )

    expect(structureDetailCreateCalls.length).toBe(1)
    expect(structureDetailCreateCalls[0][1]).toMatchObject({
      structuralElementId: 'e1'
    })
  })
})
