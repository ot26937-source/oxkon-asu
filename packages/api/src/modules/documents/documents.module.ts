import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import type { ConfigType } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { StorageModule } from '../../common/storage/storage.module'
import { docRenderConfig } from '../../config/doc-render.config'
import { redisConfig } from '../../config/redis.config'
import { DatasetModule } from '../dataset/dataset.module'
import { isWorkerRole } from '../ingest/ingest.constants'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { DocumentRenderClient } from './doc-render.client'
import { DocumentRenderService } from './document-render.service'
import { DocumentsController, DocumentTemplatesController, TemplateVersionsController } from './documents.controller'
import { DOCUMENT_RENDER_QUEUE } from './documents.constants'
import { DocumentsService } from './documents.service'
import { DocumentArtifactEntity } from './entities/document-artifact.entity'
import { DocumentJobEntity } from './entities/document-job.entity'
import { DocumentTemplateEntity } from './entities/document-template.entity'
import { TemplateVersionEntity } from './entities/template-version.entity'
import { DocumentRenderProcessor } from './processors/render.processor'
import { DocumentTemplatesService, TemplateVersionsService } from './templates.service'

/** В роли "api" процессор не поднимается: HTTP-процесс только ставит джобы. */
const Processors = isWorkerRole() ? [DocumentRenderProcessor] : []

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule.forFeature(redisConfig)],
      inject: [redisConfig.KEY],
      useFactory: (redis: ConfigType<typeof redisConfig>) => ({
        connection: { host: redis.host, port: redis.port }
      })
    }),
    BullModule.registerQueue({ name: DOCUMENT_RENDER_QUEUE }),
    TypeOrmModule.forFeature([
      DocumentTemplateEntity,
      TemplateVersionEntity,
      DocumentJobEntity,
      DocumentArtifactEntity,
      MediaAssetEntity
    ]),
    ConfigModule.forFeature(docRenderConfig),
    StorageModule,
    DatasetModule
  ],
  controllers: [DocumentsController, DocumentTemplatesController, TemplateVersionsController],
  providers: [
    DocumentsService,
    DocumentRenderService,
    DocumentTemplatesService,
    TemplateVersionsService,
    DocumentRenderClient,
    ...Processors
  ]
})
export class DocumentsModule {}
