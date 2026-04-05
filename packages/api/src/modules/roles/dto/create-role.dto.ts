import { IsNotEmpty, IsString, MaxLength } from 'class-validator'

export class CreateRoleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  code!: string

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string
}
