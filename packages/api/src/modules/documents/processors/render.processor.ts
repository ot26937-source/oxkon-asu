import { Processor, WorkerHost } from '@nestjs/bullmq'
import type { Job } from 'bullmq'

import { DocumentRenderService } from '../document-render.service'
import { DOCUMENT_RENDER_QUEUE, renderWorkerOptions } from '../documents.constants'
import type { RenderJobData } from '../documents.constants'

@Processor(DOCUMENT_RENDER_QUEUE, renderWorkerOptions())
export class DocumentRenderProcessor extends WorkerHost {
  constructor(private readonly renderService: DocumentRenderService) {
    super()
  }

  async process(job: Job<RenderJobData>): Promise<void> {
    await this.renderService.run(job.data.documentJobId, job.attemptsMade + 1 >= (job.opts.attempts ?? 1))
  }
}
