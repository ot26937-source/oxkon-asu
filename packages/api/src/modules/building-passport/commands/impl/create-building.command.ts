import type { CreateBuildingDto } from '../../dto/create-building.dto'

export class CreateBuildingCommand {
  constructor(public readonly dto: CreateBuildingDto) {}
}
