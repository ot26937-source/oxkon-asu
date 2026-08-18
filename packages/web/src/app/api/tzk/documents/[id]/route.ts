import { NextResponse } from 'next/server'

import { tzkGet } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const GET = withUser(async (_req: Request, { params }: { params: Promise<{ id: string }> }, userId) => {
  const { id } = await params

  const { res, data } = await tzkGet(`/documents/${id}`, userId)

  return NextResponse.json(data, { status: res.status })
})
