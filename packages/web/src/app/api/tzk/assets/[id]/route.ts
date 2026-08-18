import { NextResponse } from 'next/server'

import { tzkGet } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

/** Отдаёт метаданные и временные ссылки на оригинал и превью. */
export const GET = withUser(async (_req: Request, { params }: { params: Promise<{ id: string }> }, userId) => {
  const { id } = await params

  const { res, data } = await tzkGet(`/assets/${id}`, userId)

  return NextResponse.json(data, { status: res.status })
})
