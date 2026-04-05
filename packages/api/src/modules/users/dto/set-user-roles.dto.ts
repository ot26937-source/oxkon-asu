import { ArrayNotEmpty, ArrayUnique, IsArray, IsString, MaxLength } from 'class-validator'

export class SetUserRolesDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  roleCodes!: string[]
}
