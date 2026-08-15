import { createParamDecorator } from '@nestjs/common'
import type { ExecutionContext } from '@nestjs/common'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Инженер из mock-auth (заголовок x-user-id). В аудит попадает только валидный uuid:
 * колонки createdBy/reviewedBy — uuid, мусор из заголовка не должен ронять запись.
 */
export const UserId = createParamDecorator((_data: unknown, context: ExecutionContext): string | null => {
  const value = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>().headers['x-user-id']

  return value && UUID_PATTERN.test(value) ? value : null
})
