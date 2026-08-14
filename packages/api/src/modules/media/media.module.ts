import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { StorageModule } from '../../common/storage/storage.module'
import { MediaAssetEntity } from './entities/media-asset.entity'
import { AssetsController, ObjectAssetsController } from './media.controller'
import { MediaService } from './media.service'

@Module({
  imports: [TypeOrmModule.forFeature([MediaAssetEntity]), StorageModule],
  controllers: [ObjectAssetsController, AssetsController],
  providers: [MediaService],
  exports: [MediaService]
})
export class MediaModule {}
