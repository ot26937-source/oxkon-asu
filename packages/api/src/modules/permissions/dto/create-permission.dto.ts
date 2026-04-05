import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator'

export class CreatePermissionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(96)
  code!: string

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string
}
