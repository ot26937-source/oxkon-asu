import { NextResponse } from 'next/server'

import { tzkGet } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const GET = withUser(async (req: Request, { params }: { params: Promise<{ buildingId: string }> }, userId) => {
  const { buildingId } = await params
  const query = new URL(req.url).search

  const { res, data } = await tzkGet(`/objects/${buildingId}/extractions${query}`, userId)

  return NextResponse.json(data, { status: res.status })
})
