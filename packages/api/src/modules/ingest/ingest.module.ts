import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import type { ConfigType } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { LlmModule } from '../../common/llm/llm.module'
import { StorageModule } from '../../common/storage/storage.module'
import { docRenderConfig } from '../../config/doc-render.config'
import { redisConfig } from '../../config/redis.config'
import { ObjectDatasetEntity } from '../dataset/entities/object-dataset.entity'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { MediaModule } from '../media/media.module'
import { CriticService } from './critic.service'
import { ExtractionResultEntity } from './entities/extraction-result.entity'
import { IngestJobEntity } from './entities/ingest-job.entity'
import { IngestJobRunner } from './ingest-job.runner'
import {
  DatasetCriticController,
  ExtractionsController,
  IngestJobsController,
  ObjectExtractionsController,
  ObjectIngestController
} from './ingest.controller'
import { QUEUE_BY_STAGE, isWorkerRole } from './ingest.constants'
import { IngestService } from './ingest.service'
import { PdfPagesClient } from './pdf-pages.client'
import { ClassifyProcessor } from './processors/classify.processor'
import { ExtractProcessor } from './processors/extract.processor'
import { FramesProcessor } from './processors/frames.processor'
import { PagesProcessor } from './processors/pages.processor'
import { PassportProcessor } from './processors/passport.processor'
import { PreprocessProcessor } from './processors/preprocess.processor'
import { TextProcessor } from './processors/text.processor'
import { TextExtractorClient } from './text-extractor.client'

/** В роли "api" процессоры не поднимаются: HTTP-процесс только ставит джобы. */
const Processors = isWorkerRole()
  ? [
      PreprocessProcessor,
      ClassifyProcessor,
      ExtractProcessor,
      PassportProcessor,
      FramesProcessor,
      TextProcessor,
      PagesProcessor
    ]
  : []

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
      { name: QUEUE_BY_STAGE.extract },
      { name: QUEUE_BY_STAGE.passport },
      { name: QUEUE_BY_STAGE.frames },
      { name: QUEUE_BY_STAGE.text },
      { name: QUEUE_BY_STAGE.pages }
    ),
    TypeOrmModule.forFeature([IngestJobEntity, ExtractionResultEntity, MediaAssetEntity, ObjectDatasetEntity]),
    StorageModule,
    LlmModule,
    ConfigModule.forFeature(docRenderConfig),
    MediaModule
  ],
  controllers: [
    ObjectIngestController,
    IngestJobsController,
    ObjectExtractionsController,
    ExtractionsController,
    DatasetCriticController
  ],
  providers: [IngestService, IngestJobRunner, CriticService, TextExtractorClient, PdfPagesClient, ...Processors]
})
export class IngestModule {}
