'use client'

// React Imports
import { useEffect, useState } from 'react'

// MUI Imports
import CircularProgress from '@mui/material/CircularProgress'

// Type Imports
import type { AssetDetail } from '@/types/apps/tzkTypes'

/**
 * Ссылки на файлы временные и выдаются поштучно, поэтому уже полученные держим в памяти вкладки:
 * иначе прокрутка таблицы и переключение вкладок дёргали бы бэкенд на каждый кадр.
 */
const urlCache = new Map<string, string | null>()

type Props = {
  assetId: string
  alt: string
  className?: string

  /** true — оригинал вместо превью (крупный просмотр). */
  raw?: boolean
}

const AssetImage = ({ assetId, alt, className, raw = false }: Props) => {
  const cacheKey = raw ? `${assetId}:raw` : assetId

  const [url, setUrl] = useState<string | null | undefined>(urlCache.get(cacheKey))

  useEffect(() => {
    if (urlCache.has(cacheKey)) {
      setUrl(urlCache.get(cacheKey))

      return
    }

    let active = true

    const load = async () => {
      const res = await fetch(`/api/tzk/assets/${assetId}`, { cache: 'no-store' })
      const data = res.ok ? ((await res.json()) as AssetDetail) : null
      const link = data ? (raw ? data.rawUrl : (data.previewUrl ?? data.rawUrl)) : null

      urlCache.set(cacheKey, link)

      if (active) {
        setUrl(link)
      }
    }

    load().catch(() => {
      urlCache.set(cacheKey, null)

      if (active) {
        setUrl(null)
      }
    })

    return () => {
      active = false
    }
  }, [assetId, cacheKey, raw])

  if (url === undefined) {
    return <CircularProgress size={20} />
  }

  if (url === null) {
    return <i className='tabler-photo-off text-textDisabled' />
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />
}

export default AssetImage
