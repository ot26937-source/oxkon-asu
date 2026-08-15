import { Transform, plainToInstance } from 'class-transformer'
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min, validateSync } from 'class-validator'

const toBoolean = ({ value }: { value: unknown }) => value === true || value === 'true'

export class EnvironmentVariables {
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 4000

  @IsOptional()
  @IsString()
  DB_HOST: string = '127.0.0.1'

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(65535)
  DB_PORT: number = 5432

  @IsOptional()
  @IsString()
  DB_USER: string = 'postgres'

  @IsOptional()
  @IsString()
  DB_PASSWORD: string = 'postgres'

  @IsOptional()
  @IsString()
  DB_NAME: string = 'vuexy_api'

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  DB_SSL: boolean = false

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  DB_LOGGING: boolean = false

  @IsOptional()
  @IsString()
  S3_ENDPOINT: string = 'http://127.0.0.1:9000'

  @IsOptional()
  @IsString()
  S3_REGION: string = 'us-east-1'

  @IsOptional()
  @IsString()
  S3_BUCKET: string = 'oxkon'

  @IsOptional()
  @IsString()
  S3_ACCESS_KEY: string = 'minioadmin'

  @IsOptional()
  @IsString()
  S3_SECRET_KEY: string = 'minioadmin'

  @IsOptional()
  @IsString()
  REDIS_HOST: string = '127.0.0.1'

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT: number = 6379

  /** doc-render — единственный источник правды о схеме датасета (POST /validate). */
  @IsOptional()
  @IsString()
  DOC_RENDER_URL: string = 'http://127.0.0.1:8080'

  @IsOptional()
  @IsString()
  LLM_BASE_URL: string = 'http://127.0.0.1:8000/v1'

  @IsOptional()
  @IsString()
  LLM_API_KEY: string = ''

  @IsOptional()
  @IsString()
  LLM_MODEL: string = 'Qwen3.6-36b-a3b'

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1000)
  LLM_TIMEOUT_MS: number = 120000

  /** 'api' — только HTTP, 'worker' — только процессоры очередей. */
  @IsOptional()
  @IsIn(['api', 'worker'])
  ROLE: string = 'api'

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  WORKER_CONCURRENCY: number = 2
}

export function validateEnv(raw: Record<string, unknown>): EnvironmentVariables {
  const config = plainToInstance(EnvironmentVariables, raw, { enableImplicitConversion: false })

  const errors = validateSync(config, { skipMissingProperties: false, whitelist: false })

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n${errors.map(error => error.toString()).join('\n')}`)
  }

  return config
}
