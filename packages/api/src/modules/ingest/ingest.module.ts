import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import type { ConfigType } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { LlmModule } from '../../common/llm/llm.module'
import { StorageModule } from '../../common/storage/storage.module'
import { redisConfig } from '../../config/redis.config'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { ExtractionResultEntity } from './entities/extraction-result.entity'
import { IngestJobEntity } from './entities/ingest-job.entity'
import { IngestJobRunner } from './ingest-job.runner'
import { IngestJobsController, ObjectExtractionsController, ObjectIngestController } from './ingest.controller'
import { QUEUE_BY_STAGE, isWorkerRole } from './ingest.constants'
import { IngestService } from './ingest.service'
import { ClassifyProcessor } from './processors/classify.processor'
import { ExtractProcessor } from './processors/extract.processor'
import { PreprocessProcessor } from './processors/preprocess.processor'

/** В роли "api" процессоры не поднимаются: HTTP-процесс только ставит джобы. */
const Processors = isWorkerRole() ? [PreprocessProcessor, ClassifyProcessor, ExtractProcessor] : []

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule.forFeature(redisConfig)],
      inject: [redisConfig.KEY],
      useFactory: (redis: ConfigType<typeof redisConfig>) => ({
        connection: { host: redis.host, port: redis.port }
      })
    }),
    BullModule.registerQueue(
      { name: QUEUE_BY_STAGE.preprocess },
      { name: QUEUE_BY_STAGE.classify },
      { name: QUEUE_BY_STAGE.extract }
    ),
    TypeOrmModule.forFeature([IngestJobEntity, ExtractionResultEntity, MediaAssetEntity]),
    StorageModule,
    LlmModule
  ],
  controllers: [ObjectIngestController, IngestJobsController, ObjectExtractionsController],
  providers: [IngestService, IngestJobRunner, ...Processors]
})
export class IngestModule {}
