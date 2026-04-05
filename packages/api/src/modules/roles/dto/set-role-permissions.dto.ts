import { ArrayNotEmpty, ArrayUnique, IsArray, IsString, MaxLength } from 'class-validator'

export class SetRolePermissionsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(96, { each: true })
  permissionCodes!: string[]
}
