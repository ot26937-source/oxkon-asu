import { NextResponse } from 'next/server'

import { tzkGet } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

export const GET = withUser(async (_req, _ctx, userId) => {
  const { res, data } = await tzkGet('/templates', userId)

  return NextResponse.json(data, { status: res.status })
})
