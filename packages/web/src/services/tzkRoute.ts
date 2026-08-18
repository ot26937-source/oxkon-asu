import { NextResponse } from 'next/server'

import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'

/**
 * Обработчики раздела ТЗК проксируют бэкенд, у которого нет собственной аутентификации,
 * поэтому сессию обязан проверять каждый из них: страницы закрыты AuthGuard'ом, а прокси
 * без этой обёртки открыт всем. Идентификатор пользователя уходит дальше в x-user-id —
 * им подписываются решения инженера в журнале приёмки.
 */
export function withUser<C>(
  handler: (req: Request, context: C, userId: string) => Promise<Response>
): (req: Request, context: C) => Promise<Response> {
  return async (req, context) => {
    const session = await getServerSession(authOptions).catch(() => null)
    const userId = session?.user?.id

    if (!userId) {
      return NextResponse.json({ message: 'Требуется вход в систему' }, { status: 401 })
    }

    return handler(req, context, userId)
  }
}
