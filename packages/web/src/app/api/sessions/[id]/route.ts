import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

import { deleteSession } from '@/services/sessions'

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const c = await cookies()
  const sessionId = c.get('bk_session_id')?.value

  const { res, data } = await deleteSession({ id, sessionId })

  return NextResponse.json(data, { status: res.status })
}
