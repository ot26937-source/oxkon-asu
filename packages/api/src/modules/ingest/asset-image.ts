import { UnrecoverableError } from 'bullmq'
import type { Repository } from 'typeorm'

import type { LlmImage } from '../../common/llm/llm.client'
import type { StorageService } from '../../common/storage/storage.service'
import type { MediaAssetEntity } from '../media/entities/media-asset.entity'

export async function loadAsset(
  assets: Repository<MediaAssetEntity>,
  assetId: string
): Promise<MediaAssetEntity> {
  const asset = await assets.findOne({ where: { id: assetId } })

  if (!asset) {
    throw new UnrecoverableError(`Media asset ${assetId} not found`)
  }

  return asset
}

/** В LLM уходит рабочая копия (~1600px, jpeg), а не оригинал: меньше токенов и трафика. */
export async function loadWorkImage(storage: StorageService, asset: MediaAssetEntity): Promise<LlmImage> {
  if (!asset.s3KeyWork) {
    throw new UnrecoverableError(`Media asset ${asset.id} has no work copy`)
  }

  return { base64: (await storage.getBuffer(asset.s3KeyWork)).toString('base64'), mime: 'image/jpeg' }
}
