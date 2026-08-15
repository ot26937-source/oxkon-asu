import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

import { docRenderConfig } from '../../config/doc-render.config'
import { ExtractionResultEntity } from '../ingest/entities/extraction-result.entity'
import { MediaAssetEntity } from '../media/entities/media-asset.entity'
import { ObjectDatasetController } from './dataset.controller'
import { DatasetService } from './dataset.service'
import { DocRenderClient } from './doc-render.client'
import { ObjectDatasetEntity } from './entities/object-dataset.entity'

@Module({
  imports: [
    TypeOrmModule.forFeature([ObjectDatasetEntity, ExtractionResultEntity, MediaAssetEntity]),
    ConfigModule.forFeature(docRenderConfig)
  ],
  controllers: [ObjectDatasetController],
  providers: [DatasetService, DocRenderClient],
  // Модуль documents читает версии датасета через этот сервис, а не своим запросом к таблице;
  // модуль drafting берёт отсюда же справочник НД doc-render.
  exports: [DatasetService, DocRenderClient]
})
export class DatasetModule {}
