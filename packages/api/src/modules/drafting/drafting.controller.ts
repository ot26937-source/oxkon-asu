import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { DraftingService } from './drafting.service'
import { DraftReportDto } from './dto/draft-report.dto'
import { GenerateDraftsDto } from './dto/generate-drafts.dto'

@ApiTags('drafting')
@Controller('objects/:buildingId/drafts')
export class ObjectDraftsController {
  constructor(private readonly draftingService: DraftingService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Write section drafts for the constructions of a dataset version (drafts go to review, not to the dataset)'
  })
  @ApiResponse({ status: 200, type: DraftReportDto })
  @ApiResponse({ status: 404, description: 'Dataset version not found' })
  @ApiResponse({ status: 422, description: 'В версии датасета нет конструкций' })
  async generate(
    @Param('buildingId', new ParseUUIDPipe({ version: '7' })) buildingId: string,
    @Body() dto: GenerateDraftsDto
  ): Promise<DraftReportDto> {
    return this.draftingService.generate(buildingId, dto)
  }
}
