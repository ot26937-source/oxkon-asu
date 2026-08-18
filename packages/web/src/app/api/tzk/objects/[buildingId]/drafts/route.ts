import { NextResponse } from 'next/server'

import { tzkSend } from '@/services/tzk'
import { withUser } from '@/services/tzkRoute'

/** Генерация черновиков разделов синхронная и идёт минуты: ответ ждём до конца. */
export const maxDuration = 600

export const POST = withUser(async (req: Request, { params }: { params: Promise<{ buildingId: string }> }, userId) => {
  const { buildingId } = await params

  const { res, data } = await tzkSend(`/objects/${buildingId}/drafts`, 'POST', await req.text(), userId)

  return NextResponse.json(data, { status: res.status })
})
