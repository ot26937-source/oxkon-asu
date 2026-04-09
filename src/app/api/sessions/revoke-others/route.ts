import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export async function POST() {
  const backendUrl = process.env.BACKEND_API_URL ?? 'http://localhost:4000'

  const c = await cookies()
  const sessionId = c.get('bk_session_id')?.value

  if (!sessionId) {
    return NextResponse.json({ error: 'No current session' }, { status: 400 })
  }

  const res = await fetch(`${backendUrl}/sessions/revoke-others`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(sessionId ? { 'x-session-id': sessionId } : {}) },
    body: JSON.stringify({ exceptSessionId: sessionId })
  })

  const data = await res.json()

  return NextResponse.json(data, { status: res.status })
}
