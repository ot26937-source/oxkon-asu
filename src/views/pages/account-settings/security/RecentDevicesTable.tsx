'use client'

// React Imports
import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'

// MUI Imports
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

type RecentDeviceDataType = {
  id: string
  userAgent: string | null
  ip: string | null
  deviceName: string | null
  createdAt: string
  revokedAt: string | null
}

const iconForUA = (ua: string | null): ReactElement => {
  const s = ua?.toLowerCase() || ''

  if (s.includes('iphone') || s.includes('ipad') || s.includes('ios'))
    return <i className='tabler-device-mobile text-[22px] text-error' />
  if (s.includes('android')) return <i className='tabler-brand-android text-[22px] text-success' />
  if (s.includes('mac') || s.includes('safari')) return <i className='tabler-brand-apple text-[22px] text-secondary' />
  if (s.includes('windows')) return <i className='tabler-brand-windows text-[22px] text-info' />
  if (s.includes('linux')) return <i className='tabler-brand-linux text-[22px] text-warning' />

  return <i className='tabler-device-laptop text-[22px] text-textPrimary' />
}

const RecentDevicesTable = () => {
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<RecentDeviceDataType[]>([])

  const load = async () => {
    setLoading(true)

    try {
      const res = await fetch('/api/sessions', { cache: 'no-store' })
      const data = await res.json()

      if (Array.isArray(data)) {
        setItems(
          data.map((s: any) => ({
            id: s.id,
            userAgent: s.userAgent ?? null,
            ip: s.ip ?? null,
            deviceName: s.deviceName ?? null,
            createdAt: s.createdAt,
            revokedAt: s.revokedAt ?? null
          }))
        )
      } else {
        setItems([])
      }
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const revoke = async (id: string) => {
    await fetch(`/api/sessions/${id}`, { method: 'DELETE' })
    load()
  }

  const revokeOthers = async () => {
    await fetch('/api/sessions/revoke-others', { method: 'POST' })
    load()
  }

  return (
    <Card>
      <CardHeader
        title='Recent Devices'
        action={
          <Button variant='outlined' size='small' onClick={revokeOthers} startIcon={<i className='tabler-logout' />}>
            Sign out other devices
          </Button>
        }
      />
      <div className='overflow-x-auto'>
        {loading ? (
          <div className='flex justify-center p-6'>
            <CircularProgress size={24} />
          </div>
        ) : (
          <table className={tableStyles.table}>
            <thead>
              <tr>
                <th>Agent</th>
                <th>IP</th>
                <th>Device</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id}>
                  <td>
                    <div className='flex items-center gap-2.5'>
                      {iconForUA(item.userAgent)}
                      <Typography className='font-medium' color='text.primary'>
                        {item.userAgent || 'Unknown'}
                      </Typography>
                    </div>
                  </td>
                  <td>
                    <Typography>{item.ip || '-'}</Typography>
                  </td>
                  <td>
                    <Typography>{item.deviceName || '-'}</Typography>
                  </td>
                  <td>
                    <Typography>{new Date(item.createdAt).toLocaleString()}</Typography>
                  </td>
                  <td>
                    <IconButton color='error' onClick={() => revoke(item.id)} size='small'>
                      <i className='tabler-logout' />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  )
}

export default RecentDevicesTable
