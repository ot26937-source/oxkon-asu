import type { Readable } from 'node:stream'

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Inject, Injectable } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'

import { s3Config } from '../../config/s3.config'

@Injectable()
export class StorageService {
  private readonly client: S3Client
  private readonly bucket: string

  constructor(@Inject(s3Config.KEY) config: ConfigType<typeof s3Config>) {
    this.bucket = config.bucket
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
      forcePathStyle: true
    })
  }

  async put(key: string, body: Buffer | Readable, contentType: string, contentLength?: number): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentLength: contentLength
      })
    )
  }

  async get(key: string): Promise<Readable> {
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }))

    return response.Body as Readable
  }

  async getBuffer(key: string): Promise<Buffer> {
    const chunks: Buffer[] = []

    for await (const chunk of await this.get(key)) {
      chunks.push(chunk as Buffer)
    }

    return Buffer.concat(chunks)
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }))

      return true
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) {
        return false
      }

      throw error
    }
  }

  async presignedGetUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: expiresInSeconds
    })
  }
}
