import { NextResponse } from 'next/server'

import { tzkGet } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const GET = withUser(async (_req: Request, { params }: { params: Promise<{ key: string }> }, userId) => {
  const { key } = await params

  const { res, data } = await tzkGet(`/templates/${key}/versions`, userId)

  return NextResponse.json(data, { status: res.status })
})
