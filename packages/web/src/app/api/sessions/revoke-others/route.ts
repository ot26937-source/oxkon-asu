import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

import { revokeOtherSessions } from '@/services/sessions'

export async function POST() {
  const c = await cookies()
  const sessionId = c.get('bk_session_id')?.value

  if (!sessionId) {
    return NextResponse.json({ error: 'No current session' }, { status: 400 })
  }

  const { res, data } = await revokeOtherSessions(sessionId)

  return NextResponse.json(data, { status: res.status })
}
