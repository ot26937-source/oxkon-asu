import { NextResponse } from 'next/server'

import { tzkGet, tzkSend } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const GET = withUser(async (req: Request, _ctx, userId) => {
  const query = new URL(req.url).search

  const { res, data } = await tzkGet(`/documents${query}`, userId)

  return NextResponse.json(data, { status: res.status })
})

export const POST = withUser(async (req: Request, _ctx, userId) => {
  const { res, data } = await tzkSend('/documents', 'POST', await req.text(), userId)

  return NextResponse.json(data, { status: res.status })
})
