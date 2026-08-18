import { NextResponse } from 'next/server'

import { tzkGet, tzkSend } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

type Params = { params: Promise<{ buildingId: string }> }

export const GET = withUser(async (req: Request, { params }: Params, userId) => {
  const { buildingId } = await params
  const query = new URL(req.url).search

  const { res, data } = await tzkGet(`/objects/${buildingId}/dataset${query}`, userId)

  return NextResponse.json(data, { status: res.status })
})

/** Тело — JSON merge patch: null удаляет ключ. Создаёт новую версию датасета. */
export const PATCH = withUser(async (req: Request, { params }: Params, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkSend(`/objects/${buildingId}/dataset`, 'PATCH', await req.text(), userId)

  return NextResponse.json(data, { status: res.status })
})
