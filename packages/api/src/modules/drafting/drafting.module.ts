import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { LlmModule } from '../../common/llm/llm.module'
import { DatasetModule } from '../dataset/dataset.module'
import { ExtractionResultEntity } from '../ingest/entities/extraction-result.entity'
import { ObjectDraftsController } from './drafting.controller'
import { DraftingService } from './drafting.service'

@Module({
  imports: [TypeOrmModule.forFeature([ExtractionResultEntity]), DatasetModule, LlmModule],
  controllers: [ObjectDraftsController],
  providers: [DraftingService]
})
export class DraftingModule {}
