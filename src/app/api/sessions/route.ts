import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export async function GET() {
  const backendUrl = process.env.BACKEND_API_URL ?? 'http://localhost:4000'

  const c = await cookies()
  const sessionId = c.get('bk_session_id')?.value

  const res = await fetch(`${backendUrl}/sessions`, {
    headers: sessionId ? { 'x-session-id': sessionId } : undefined,
    cache: 'no-store'
  })

  const data = await res.json()

  return NextResponse.json(data, { status: res.status })
}
