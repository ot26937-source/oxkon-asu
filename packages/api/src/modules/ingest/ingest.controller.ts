import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { UserId } from '../../common/user-id.decorator'
import { CriticService } from './critic.service'
import { CriticReportDto } from './dto/critic-report.dto'
import { IngestSummaryDto } from './dto/ingest-summary.dto'
import { ListExtractionsQueryDto } from './dto/list-extractions-query.dto'
import { ReviewExtractionDto } from './dto/review-extraction.dto'
import { RunCriticDto } from './dto/run-critic.dto'
import { StartIngestDto } from './dto/start-ingest.dto'
import { ExtractionResultEntity } from './entities/extraction-result.entity'
import { IngestJobEntity } from './entities/ingest-job.entity'
import { IngestService } from './ingest.service'

@ApiTags('ingest')
@Controller('objects/:buildingId/ingest')
export class ObjectIngestController {
  constructor(private readonly ingestService: IngestService) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({ summary: 'Queue the photo pipeline for the building assets' })
  @ApiResponse({ status: 202, type: [IngestJobEntity] })
  async start(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Body() dto: StartIngestDto
  ): Promise<IngestJobEntity[]> {
    return this.ingestService.start(buildingId, dto)
  }

  @Get('summary')
  @ApiOperation({ summary: 'Ingest job counters per stage and status (UI polling)' })
  @ApiResponse({ status: 200, type: IngestSummaryDto })
  async summary(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string
  ): Promise<IngestSummaryDto> {
    return this.ingestService.summary(buildingId)
  }
}

@ApiTags('ingest')
@Controller('ingest/jobs')
export class IngestJobsController {
  constructor(private readonly ingestService: IngestService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get an ingest job' })
  @ApiResponse({ status: 200, type: IngestJobEntity })
  @ApiResponse({ status: 404, description: 'Ingest job not found' })
  async findOne(@Param('id', new ParseUUIDPipe({ version: '7' })) id: string): Promise<IngestJobEntity> {
    return this.ingestService.getJob(id)
  }
}

@ApiTags('ingest')
@Controller('objects/:buildingId/extractions')
export class ObjectExtractionsController {
  constructor(private readonly ingestService: IngestService) {}

  @Get()
  @ApiOperation({ summary: 'List extraction results of a building' })
  @ApiResponse({ status: 200, type: [ExtractionResultEntity] })
  async list(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Query() query: ListExtractionsQueryDto
  ): Promise<ExtractionResultEntity[]> {
    return this.ingestService.listExtractions(buildingId, query)
  }
}

@ApiTags('ingest')
@Controller('objects/:buildingId/dataset/critic')
export class DatasetCriticController {
  constructor(private readonly criticService: CriticService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Run the dataset self-check and attach its findings to the source extractions' })
  @ApiResponse({ status: 200, type: CriticReportDto })
  @ApiResponse({ status: 404, description: 'Dataset version not found' })
  async run(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Body() dto: RunCriticDto
  ): Promise<CriticReportDto> {
    return this.criticService.run(buildingId, dto.version)
  }
}

@ApiTags('ingest')
@Controller('extractions')
export class ExtractionsController {
  constructor(private readonly ingestService: IngestService) {}

  @Post(':id/review')
  @HttpCode(200)
  @ApiOperation({ summary: 'Engineer review of an extraction result: accept, edit or reject' })
  @ApiResponse({ status: 200, type: ExtractionResultEntity })
  @ApiResponse({ status: 404, description: 'Extraction result not found' })
  @ApiResponse({ status: 422, description: 'Замечание severity=error нельзя принять действием accept' })
  async review(
    @Param('id', new ParseUUIDPipe({ version: '7' })) id: string,
    @Body() dto: ReviewExtractionDto,
    @UserId() userId: string | null
  ): Promise<ExtractionResultEntity> {
    return this.ingestService.review(id, dto, userId)
  }
}
