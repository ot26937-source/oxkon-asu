import { ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import request from 'supertest'
import type { DataSourceOptions } from 'typeorm'

import { OrganizationsModule } from '../../src/modules/organizations/organizations.module'
import { OrganizationEntity } from '../../src/modules/organizations/organization.entity'
import { createPgMemTypeOrmDataSource } from '../utils/pg-mem'

describe('Organizations e2e', () => {
  test('CRUD /organizations', async () => {
    const entities = [OrganizationEntity]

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
        OrganizationsModule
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

    const createRes = await request(httpServer)
      .post('/api/v1/organizations')
      .send({
        nameFull: 'ООО «Стройэксперт»',
        shortName: 'Стройэксперт',
        inn: '7701234567',
        ogrn: '1027700000000',
        kpp: '770101001',
        address: 'г. Москва, ул. Примерная, д. 1',
        email: 'info@example.com',
        sroCertNumber: 'СРО-С-031.1-2019',
        sroCertDate: '2019-05-01'
      })
      .expect(201)

    const id = createRes.body.id

    expect(id).toBeDefined()
    expect(createRes.body.nameFull).toBe('ООО «Стройэксперт»')
    expect(createRes.body.inn).toBe('7701234567')
    expect(createRes.body.createdAt).toBeDefined()

    const listRes = await request(httpServer).get('/api/v1/organizations').expect(200)

    expect(listRes.body).toHaveLength(1)
    expect(listRes.body[0].id).toBe(id)

    const getRes = await request(httpServer).get(`/api/v1/organizations/${id}`).expect(200)

    expect(getRes.body.nameFull).toBe('ООО «Стройэксперт»')
    expect(getRes.body.sroCertDate).toBe('2019-05-01')

    const patchRes = await request(httpServer)
      .patch(`/api/v1/organizations/${id}`)
      .send({ shortName: 'СЭ' })
      .expect(200)

    expect(patchRes.body.shortName).toBe('СЭ')
    expect(patchRes.body.nameFull).toBe('ООО «Стройэксперт»')

    await request(httpServer).post('/api/v1/organizations').send({ nameFull: 'ООО «Х»', inn: 'abc' }).expect(400)

    await request(httpServer).post('/api/v1/organizations').send({ shortName: 'Без имени' }).expect(400)

    // BaseController.remove не ставит @HttpCode(204) — де-факто 200 с пустым телом, как у всех справочников
    await request(httpServer).delete(`/api/v1/organizations/${id}`).expect(200)

    await request(httpServer).get(`/api/v1/organizations/${id}`).expect(404)

    await app.close()
  })
})
