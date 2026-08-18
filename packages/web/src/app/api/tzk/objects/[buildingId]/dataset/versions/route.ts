import { NextResponse } from 'next/server'

import { tzkGet } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const GET = withUser(async (_req: Request, { params }: { params: Promise<{ buildingId: string }> }, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkGet(`/objects/${buildingId}/dataset/versions`, userId)

  return NextResponse.json(data, { status: res.status })
})
