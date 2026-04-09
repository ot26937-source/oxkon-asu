import { NextResponse } from 'next/server'
import { headers } from 'next/headers'

import { getServerSession } from 'next-auth'

import { authOptions } from '@/libs/auth'

export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  const body = (await req.json().catch(() => ({}))) as { deviceName?: string | null }
  const deviceName = body?.deviceName ?? null
  const email = session?.user?.email || null

  const backendUrl = process.env.BACKEND_API_URL ?? 'http://localhost:4000'

  if (!email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const h = await headers()
  const ua = h.get('user-agent') ?? ''

  const res = await fetch(`${backendUrl}/sessions/ensure`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-agent': ua },
    body: JSON.stringify({ email, deviceName })
  })

  const data = await res.json()

  if (!res.ok) {
    return NextResponse.json(data, { status: res.status })
  }

  const sessionId: string | undefined = data?.id
  const response = NextResponse.json({ id: sessionId })

  if (sessionId) {
    response.cookies.set('bk_session_id', sessionId, { httpOnly: true, sameSite: 'lax', path: '/' })
  }

  return response
}
