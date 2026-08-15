import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common'
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { UserId } from '../../common/user-id.decorator'
import { DatasetService } from './dataset.service'
import { ApproveDatasetDto } from './dto/approve-dataset.dto'
import { DatasetVersionDto } from './dto/dataset-version.dto'
import { GetDatasetQueryDto } from './dto/get-dataset-query.dto'
import { ValidationReportDto } from './dto/validation-report.dto'
import { ObjectDatasetEntity } from './entities/object-dataset.entity'

@ApiTags('dataset')
@Controller('objects/:buildingId/dataset')
export class ObjectDatasetController {
  constructor(private readonly datasetService: DatasetService) {}

  @Get()
  @ApiOperation({ summary: 'Get the latest dataset version or a specific one' })
  @ApiResponse({ status: 200, type: ObjectDatasetEntity })
  @ApiResponse({ status: 404, description: 'Dataset not found' })
  async get(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Query() query: GetDatasetQueryDto
  ): Promise<ObjectDatasetEntity> {
    return this.datasetService.find(buildingId, query.version)
  }

  @Get('versions')
  @ApiOperation({ summary: 'List dataset versions of the building' })
  @ApiResponse({ status: 200, type: [DatasetVersionDto] })
  async versions(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string
  ): Promise<DatasetVersionDto[]> {
    return this.datasetService.versions(buildingId)
  }

  @Post('rebuild')
  @ApiOperation({ summary: 'Assemble a new dataset version from reviewed extractions' })
  @ApiResponse({ status: 201, type: ObjectDatasetEntity })
  async rebuild(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @UserId() userId: string | null
  ): Promise<ObjectDatasetEntity> {
    return this.datasetService.rebuild(buildingId, userId)
  }

  @Post('approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a dataset version (only if doc-render validation passes)' })
  @ApiResponse({ status: 200, type: ObjectDatasetEntity })
  @ApiResponse({ status: 404, description: 'Dataset version not found' })
  @ApiResponse({ status: 422, type: ValidationReportDto, description: 'Отчёт doc-render о неполном датасете' })
  async approve(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Body() dto: ApproveDatasetDto
  ): Promise<ObjectDatasetEntity> {
    return this.datasetService.approve(buildingId, dto.version)
  }

  @Patch()
  @ApiOperation({ summary: 'Apply a JSON merge patch on top of the latest version (creates a new draft version)' })
  @ApiBody({ description: 'JSON merge patch (RFC 7386): null удаляет ключ', schema: { type: 'object' } })
  @ApiResponse({ status: 200, type: ObjectDatasetEntity })
  async patch(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Body() patch: Record<string, unknown>,
    @UserId() userId: string | null
  ): Promise<ObjectDatasetEntity> {
    return this.datasetService.patch(buildingId, patch, userId)
  }
}
