import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { IngestSummaryDto } from './dto/ingest-summary.dto'
import { ListExtractionsQueryDto } from './dto/list-extractions-query.dto'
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
