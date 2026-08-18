import type { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session {

    /** id — идентификатор пользователя бэкенда: уходит в заголовке x-user-id и подписывает решения инженера. */
    user?: DefaultSession['user'] & { id?: string }
  }
}
