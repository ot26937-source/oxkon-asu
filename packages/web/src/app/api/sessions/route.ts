import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

import { listSessions } from '@/services/sessions'

export async function GET() {
  const c = await cookies()
  const sessionId = c.get('bk_session_id')?.value

  const { res, data } = await listSessions(sessionId)

  return NextResponse.json(data, { status: res.status })
}
