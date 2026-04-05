import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'

import { AllowRolesGuard } from './allow-roles.guard'

@Module({
  providers: [{ provide: APP_GUARD, useClass: AllowRolesGuard }]
})
export class AuthzModule {}
