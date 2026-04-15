import { newDb } from 'pg-mem'
import { DataSource } from 'typeorm'
import type { DataSourceOptions } from 'typeorm'

export async function createPgMemTypeOrmDataSource(options: DataSourceOptions) {
  const db = newDb({ autoCreateForeignKeyIndices: true })

  db.public.registerFunction({
    name: 'now',
    implementation: () => new Date()
  })

  db.public.registerFunction({
    name: 'current_database',
    implementation: () => 'test'
  })

  db.public.registerFunction({
    name: 'version',
    implementation: () => 'PostgreSQL 16.0 (pg-mem)'
  })

  const postgres = db.adapters.createPg()

  const dataSource = new DataSource({
    ...(options as DataSourceOptions),
    type: 'postgres',
    driver: postgres
  } as unknown as DataSourceOptions)

  await dataSource.initialize()

  return { db, dataSource }
}
