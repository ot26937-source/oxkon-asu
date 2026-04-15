import { Body, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common'
import { ApiOperation, ApiResponse } from '@nestjs/swagger'
import type { DeepPartial } from 'typeorm'

import type { BaseUuidV7Entity } from '../modules/building-passport/entities/base-uuid-v7.entity'
import type { BaseService } from './base.service'

export abstract class BaseController<T extends BaseUuidV7Entity> {
  protected constructor(protected readonly service: BaseService<T>) {}

  @Get()
  @ApiOperation({ summary: 'Get all' })
  @ApiResponse({ status: 200, description: 'Return all entities.' })
  findAll(): Promise<T[]> {
    return this.service.findAll()
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one by ID' })
  @ApiResponse({ status: 200, description: 'Return entity by ID.' })
  @ApiResponse({ status: 404, description: 'Entity not found.' })
  findOne(@Param('id', new ParseUUIDPipe({ version: '7' })) id: string): Promise<T> {
    return this.service.findOne(id)
  }

  @Post()
  @ApiOperation({ summary: 'Create new' })
  @ApiResponse({ status: 201, description: 'The entity has been successfully created.' })
  create(@Body() dto: DeepPartial<T>): Promise<T> {
    return this.service.create(dto)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update existing' })
  @ApiResponse({ status: 200, description: 'The entity has been successfully updated.' })
  @ApiResponse({ status: 404, description: 'Entity not found.' })
  update(
    @Param('id', new ParseUUIDPipe({ version: '7' })) id: string,
    @Body() dto: DeepPartial<T>
  ): Promise<T> {
    return this.service.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete' })
  @ApiResponse({ status: 204, description: 'The entity has been successfully deleted.' })
  @ApiResponse({ status: 404, description: 'Entity not found.' })
  remove(@Param('id', new ParseUUIDPipe({ version: '7' })) id: string): Promise<void> {
    return this.service.remove(id)
  }
}
