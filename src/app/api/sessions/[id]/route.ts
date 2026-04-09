import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const backendUrl = process.env.BACKEND_API_URL ?? 'http://localhost:4000'

  const c = await cookies()
  const sessionId = c.get('bk_session_id')?.value

  const res = await fetch(`${backendUrl}/sessions/${id}`, {
    method: 'DELETE',
    headers: sessionId ? { 'x-session-id': sessionId } : undefined
  })

  const data = await res.json()

  return NextResponse.json(data, { status: res.status })
}
