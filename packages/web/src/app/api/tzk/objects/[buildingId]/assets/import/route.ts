import { NextResponse } from 'next/server'

import { tzkUpload } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const POST = withUser(async (req: Request, { params }: { params: Promise<{ buildingId: string }> }, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkUpload(`/objects/${buildingId}/assets/import`, await req.formData(), userId)

  return NextResponse.json(data, { status: res.status })
})
