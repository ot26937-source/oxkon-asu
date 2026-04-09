// Third-party Imports
import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'

// Type Imports
import type { Locale } from '@configs/i18n'
import type { ChildrenType } from '@core/types'

// Component Imports
import AuthRedirect from '@/components/AuthRedirect'

export default async function AuthGuard({ children, locale }: ChildrenType & { locale: Locale }) {
  const session = await getServerSession(authOptions).catch(() => null)

  return <>{session ? children : <AuthRedirect lang={locale} />}</>
}
