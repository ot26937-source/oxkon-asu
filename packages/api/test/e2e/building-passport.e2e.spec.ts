import { ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import request from 'supertest'
import type { DataSourceOptions } from 'typeorm'

import { BuildingPassportModule } from '../../src/modules/building-passport/building-passport.module'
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

describe('BuildingPassport e2e', () => {
  test('POST /building-passport then GET /building-passport/:id', async () => {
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

            return created.dataSource
          }
        }),
        BuildingPassportModule
      ]
    }).compile()

    const app = moduleRef.createNestApplication()

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidUnknownValues: true
      })
    )
    app.setGlobalPrefix('api/v1')
    await app.init()

    const httpServer = app.getHttpServer()

    const companyRes = await request(httpServer)
      .post('/api/v1/building-passport/dictionaries/management-companies')
      .send({ name: 'УК Тест' })
      .expect(201)

    const systemTypeRes = await request(httpServer)
      .post('/api/v1/building-passport/dictionaries/system-types')
      .send({ name: 'Теплоснабжение' })
      .expect(201)

    const elementTypeRes = await request(httpServer)
      .post('/api/v1/building-passport/dictionaries/element-types')
      .send({ name: 'Крыша' })
      .expect(201)

    const createRes = await request(httpServer)
      .post('/api/v1/building-passport')
      .send({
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
        managementCompanyId: companyRes.body.id,
        area: {
          totalArea: 100,
          residentialArea: 90,
          nonResidentialArea: 10,
          commonArea: 5,
          landArea: 1
        },
        systems: [
          {
            typeId: systemTypeRes.body.id,
            systemType: 'Центральная',
            inputsCount: 1,
            wearPercent: 54,
            details: [{ parameterName: 'material_network', parameterValue: { material: 'Сталь' } }]
          }
        ],
        elements: [
          {
            typeId: elementTypeRes.body.id,
            wearPercent: 42,
            material: 'ЖБ',
            description: 'Панели',
            details: [{ parameterName: 'roof_form', parameterValue: { form: 'Двускатная' } }]
          }
        ]
      })
      .expect(201)

    const buildingId = createRes.body.id as string

    expect(typeof buildingId).toBe('string')

    const getRes = await request(httpServer).get(`/api/v1/building-passport/${buildingId}`).expect(200)

    expect(getRes.body.id).toBe(buildingId)
    expect(getRes.body.address.city).toBe('Балашиха')
    expect(getRes.body.engineeringSystems).toHaveLength(1)
    expect(getRes.body.engineeringSystems[0].details).toHaveLength(1)
    expect(getRes.body.structuralElements).toHaveLength(1)
    expect(getRes.body.structuralElements[0].details).toHaveLength(1)

    await app.close()
  })
})
