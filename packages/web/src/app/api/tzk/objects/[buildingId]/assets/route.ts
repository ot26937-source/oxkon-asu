import { NextResponse } from 'next/server'

import { tzkGet, tzkUpload } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

type Params = { params: Promise<{ buildingId: string }> }

export const GET = withUser(async (_req: Request, { params }: Params, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkGet(`/objects/${buildingId}/assets`, userId)

  return NextResponse.json(data, { status: res.status })
})

export const POST = withUser(async (req: Request, { params }: Params, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkUpload(`/objects/${buildingId}/assets`, await req.formData(), userId)

  return NextResponse.json(data, { status: res.status })
})
