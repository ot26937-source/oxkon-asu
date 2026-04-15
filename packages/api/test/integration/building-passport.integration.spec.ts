import { Test } from '@nestjs/testing'
import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { TypeOrmModule } from '@nestjs/typeorm'
import type { INestApplication } from '@nestjs/common'
import type { DataSource, DataSourceOptions } from 'typeorm'

import { BuildingPassportModule } from '../../src/modules/building-passport/building-passport.module'
import { CreateBuildingCommand } from '../../src/modules/building-passport/commands/impl/create-building.command'
import { GetBuildingQuery } from '../../src/modules/building-passport/queries/impl/building.queries'
import { AddressEntity } from '../../src/modules/building-passport/entities/address.entity'
import { AreaEntity } from '../../src/modules/building-passport/entities/area.entity'
import { BuildingEntity } from '../../src/modules/building-passport/entities/building.entity'
import { EngineeringSystemEntity } from '../../src/modules/building-passport/entities/engineering-system.entity'
import { EngineeringSystemTypeEntity } from '../../src/modules/building-passport/entities/engineering-system-type.entity'
import { ManagementCompanyEntity } from '../../src/modules/building-passport/entities/management-company.entity'
import { ManagementHistoryEntity } from '../../src/modules/building-passport/entities/management-history.entity'
import { StructuralElementEntity } from '../../src/modules/building-passport/entities/structural-element.entity'
import { StructuralElementTypeEntity } from '../../src/modules/building-passport/entities/structural-element-type.entity'
import { StructureDetailEntity } from '../../src/modules/building-passport/entities/structure-detail.entity'
import { SystemDetailEntity } from '../../src/modules/building-passport/entities/system-detail.entity'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

describe('BuildingPassport integration', () => {
  let app: INestApplication | undefined
  let dataSource: DataSource

  afterEach(async () => {
    await app?.close()

    if (dataSource?.isInitialized) {
      await dataSource.destroy()
    }
  })

  test('creates and reads back a full building passport', async () => {
    const entities = [
      AddressEntity,
      AreaEntity,
      BuildingEntity,
      EngineeringSystemTypeEntity,
      EngineeringSystemEntity,
      SystemDetailEntity,
      StructuralElementTypeEntity,
      StructuralElementEntity,
      StructureDetailEntity,
      ManagementCompanyEntity,
      ManagementHistoryEntity
    ]

    const moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: async () =>
            ({
              type: 'postgres',
              synchronize: true,
              entities
            }) as DataSourceOptions,
          dataSourceFactory: async (options?: DataSourceOptions) => {
            if (!options) {
              throw new Error('TypeORM options are required')
            }

            const created = await createPgMemTypeOrmDataSource(options)

            dataSource = created.dataSource

            return created.dataSource
          }
        }),
        BuildingPassportModule
      ]
    }).compile()

    app = moduleRef.createNestApplication()
    await app.init()

    const commandBus = app.get(CommandBus)
    const queryBus = app.get(QueryBus)

    const companyRepo = dataSource.getRepository(ManagementCompanyEntity)
    const systemTypeRepo = dataSource.getRepository(EngineeringSystemTypeEntity)
    const elementTypeRepo = dataSource.getRepository(StructuralElementTypeEntity)

    const company = await companyRepo.save(companyRepo.create({ name: 'УК Тест' }))
    const systemType = await systemTypeRepo.save(systemTypeRepo.create({ name: 'Теплоснабжение' }))
    const elementType = await elementTypeRepo.save(elementTypeRepo.create({ name: 'Крыша' }))

    const createdBuilding = await commandBus.execute(
      new CreateBuildingCommand({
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
        managementCompanyId: company.id,
        area: {
          totalArea: 100,
          residentialArea: 90,
          nonResidentialArea: 10,
          commonArea: 5,
          landArea: 1
        },
        systems: [
          {
            typeId: systemType.id,
            systemType: 'Центральная',
            inputsCount: 1,
            wearPercent: 54,
            details: [{ parameterName: 'material_network', parameterValue: { material: 'Сталь' } }]
          }
        ],
        elements: [
          {
            typeId: elementType.id,
            wearPercent: 42,
            material: 'ЖБ',
            description: 'Панели',
            details: [{ parameterName: 'roof_form', parameterValue: { form: 'Двускатная' } }]
          }
        ]
      } as never)
    )

    const full = await queryBus.execute(new GetBuildingQuery(createdBuilding.id))

    expect(full.id).toBe(createdBuilding.id)
    expect(full.address.city).toBe('Балашиха')
    expect(full.area.totalArea).toBe(100)
    expect(full.engineeringSystems).toHaveLength(1)
    expect(full.engineeringSystems[0].details).toHaveLength(1)
    expect(full.structuralElements).toHaveLength(1)
    expect(full.structuralElements[0].details).toHaveLength(1)
    expect(full.managementHistory).toHaveLength(1)
    expect(full.managementHistory[0].company.name).toBe('УК Тест')
  })
})
