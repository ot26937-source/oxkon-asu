import { ApiProperty } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Length, Min } from 'class-validator'
import { Column, Entity, Index } from 'typeorm'

import { BaseUuidV7Entity } from '../../building-passport/entities/base-uuid-v7.entity'
import { numericTransformer } from '../../building-passport/entities/numeric.transformer'

export const MEDIA_KINDS = [
  'unknown',
  'photo',
  'passport_page',
  'video',
  'video_frame',
  'document',
  'pdf_page'
] as const

export type MediaKind = (typeof MEDIA_KINDS)[number]

export const MEDIA_STATUSES = ['registered', 'processed', 'failed'] as const

export type MediaStatus = (typeof MEDIA_STATUSES)[number]

@Entity({ name: 'media_assets' })
@Index(['buildingId', 'sha256'], { unique: true })
export class MediaAssetEntity extends BaseUuidV7Entity {
  @ApiProperty({ format: 'uuid' })
  @IsString()
  @IsNotEmpty()
  @Column({ type: 'uuid' })
  buildingId!: string

  @ApiProperty({ enum: MEDIA_KINDS, example: 'photo' })
  @IsIn(MEDIA_KINDS)
  @Column({ type: 'varchar', length: 32, default: 'unknown' })
  kind!: MediaKind

  @ApiProperty({
    required: false,
    example: 'defect_photo',
    maxLength: 64,
    description: 'Заполняется LLM-классификатором'
  })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  @Column({ type: 'varchar', length: 64, nullable: true })
  semanticType!: string | null

  @ApiProperty({ example: 'IMG_0042.JPG', maxLength: 255 })
  @IsString()
  @Length(1, 255)
  @Column({ type: 'varchar', length: 255 })
  originalName!: string

  @ApiProperty({ required: false, example: 'Фото/Фасад', maxLength: 1024 })
  @IsOptional()
  @IsString()
  @Length(1, 1024)
  @Column({ type: 'varchar', length: 1024, nullable: true })
  folderPath!: string | null

  @ApiProperty({ example: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', maxLength: 64 })
  @IsString()
  @Length(64, 64)
  @Column({ type: 'varchar', length: 64 })
  sha256!: string

  @ApiProperty({ example: 'image/jpeg', maxLength: 160 })
  @IsString()
  @Length(1, 160)
  @Column({ type: 'varchar', length: 160 })
  mime!: string

  @ApiProperty({ example: 2451234 })
  @IsInt()
  @Min(0)
  @Column({ type: 'bigint', transformer: numericTransformer })
  bytes!: number

  @ApiProperty({ example: 'raw/0195f995-1e26-7ab8-b4d5-7f50df4af001/e3b0c4.jpg', maxLength: 512 })
  @IsString()
  @Length(1, 512)
  @Column({ type: 'varchar', length: 512 })
  s3KeyRaw!: string

  @ApiProperty({ required: false, maxLength: 512 })
  @IsOptional()
  @IsString()
  @Length(1, 512)
  @Column({ type: 'varchar', length: 512, nullable: true })
  s3KeyPreview!: string | null

  @ApiProperty({ required: false, maxLength: 512 })
  @IsOptional()
  @IsString()
  @Length(1, 512)
  @Column({ type: 'varchar', length: 512, nullable: true })
  s3KeyWork!: string | null

  @ApiProperty({ required: false, example: 4032 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Column({ type: 'int', nullable: true })
  width!: number | null

  @ApiProperty({ required: false, example: 3024 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Column({ type: 'int', nullable: true })
  height!: number | null

  @ApiProperty({ required: false, example: { Make: 'Apple' } })
  @IsOptional()
  @Type(() => Object)
  @Column({ type: 'jsonb', nullable: true })
  exif!: Record<string, unknown> | null

  @ApiProperty({ required: false, format: 'uuid', description: 'Родительский ассет (видео, pdf) для кадров и страниц' })
  @IsOptional()
  @IsString()
  @Column({ type: 'uuid', nullable: true })
  parentAssetId!: string | null

  @ApiProperty({ required: false, example: 12000, description: 'Таймкод кадра внутри видео, мс' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Column({ type: 'int', nullable: true })
  timecodeMs!: number | null

  @ApiProperty({ required: false, example: 7, description: 'Номер страницы внутри исходного pdf, с 1' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Column({ type: 'int', nullable: true })
  pageNumber!: number | null

  @ApiProperty({ enum: MEDIA_STATUSES, example: 'processed' })
  @IsIn(MEDIA_STATUSES)
  @Column({ type: 'varchar', length: 16, default: 'registered' })
  status!: MediaStatus

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Column({ type: 'text', nullable: true })
  error!: string | null
}
