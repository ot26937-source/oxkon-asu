import { NextResponse } from 'next/server'

import { tzkSend } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

/** 422 — замечание severity=error нельзя принять действием accept: нужен edit или reject. */
export const POST = withUser(async (req: Request, { params }: { params: Promise<{ id: string }> }, userId) => {
  const { id } = await params

  const { res, data } = await tzkSend(`/extractions/${id}/review`, 'POST', await req.text(), userId)

  return NextResponse.json(data, { status: res.status })
})
