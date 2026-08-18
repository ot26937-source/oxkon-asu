import { NextResponse } from 'next/server'

import { tzkSend } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

/** 422 отдаётся телом ValidationReport — фронт показывает missing/errors как есть. */
export const POST = withUser(async (req: Request, { params }: { params: Promise<{ buildingId: string }> }, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkSend(`/objects/${buildingId}/dataset/approve`, 'POST', await req.text(), userId)

  return NextResponse.json(data, { status: res.status })
})
