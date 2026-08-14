import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { llmConfig } from '../../config/llm.config'
import { StorageModule } from '../storage/storage.module'
import { LlmClient } from './llm.client'
import { PromptRegistry } from './prompt.registry'

@Module({
  imports: [ConfigModule.forFeature(llmConfig), StorageModule],
  providers: [LlmClient, PromptRegistry],
  exports: [LlmClient, PromptRegistry]
})
export class LlmModule {}
