import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common'
import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'

import { CreateBuildingDto } from '../dto/create-building.dto'
import { CreateBuildingCommand } from '../commands/impl/create-building.command'
import { GetBuildingQuery, ListBuildingsQuery } from '../queries/impl/building.queries'
import { BuildingEntity } from '../entities/building.entity'

@ApiTags('building-passport')
@Controller('building-passport')
export class BuildingPassportController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a full building passport (transactional)' })
  @ApiResponse({ status: 201, type: BuildingEntity })
  async create(@Body() dto: CreateBuildingDto) {
    return this.commandBus.execute(new CreateBuildingCommand(dto))
  }

  @Get()
  @ApiOperation({ summary: 'List all building passports' })
  @ApiResponse({ status: 200, type: [BuildingEntity] })
  async list() {
    return this.queryBus.execute(new ListBuildingsQuery())
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a full building passport by ID' })
  @ApiResponse({ status: 200, type: BuildingEntity })
  @ApiResponse({ status: 404, description: 'Building not found' })
  async findOne(@Param('id', new ParseUUIDPipe({ version: '7' })) id: string) {
    return this.queryBus.execute(new GetBuildingQuery(id))
  }
}
