'use client'

// React Imports
import { useCallback, useEffect, useState } from 'react'

// Next Imports
import { useRouter } from 'next/navigation'

// MUI Imports
import Grid from '@mui/material/Grid'

// Third-party Imports
import { toast } from 'react-toastify'

// Type Imports
import type { IngestJob, IngestSummary, MediaAsset } from '@/types/apps/tzkTypes'

// Component Imports
import AssetsTable from './AssetsTable'
import IngestProgress from './IngestProgress'
import MaterialsUpload from './MaterialsUpload'
import { tzkFetch, tzkJson } from '../../../shared/api'

export type MaterialsTabProps = {
  buildingId: string
  assets: MediaAsset[]
  summary: IngestSummary
}

const POLL_INTERVAL_MS = 3000

const hasActiveJobs = (summary: IngestSummary) =>
  summary.stages.some(stage => stage.queued > 0 || stage.running > 0)

const MaterialsTab = ({ buildingId, assets: initialAssets, summary: initialSummary }: MaterialsTabProps) => {
  // States
  const [assets, setAssets] = useState(initialAssets)
  const [summary, setSummary] = useState(initialSummary)
  const [starting, setStarting] = useState(false)

  // Hooks
  const router = useRouter()

  const running = hasActiveJobs(summary)

  // Сводка слева и список объектов приходят с сервера — после наших изменений их надо пересобрать.
  const reloadAssets = useCallback(async () => {
    const { data } = await tzkFetch<MediaAsset[]>(`/objects/${buildingId}/assets`)

    if (data) {
      setAssets(data)
    }

    router.refresh()
  }, [buildingId, router])

  // Пока конвейер работает, сводка тянется сама; тосты здесь не нужны — опрос молчаливый.
  useEffect(() => {
    if (!running) {
      return
    }

    let active = true

    const timer = setInterval(async () => {
      const res = await fetch(`/api/tzk/objects/${buildingId}/ingest/summary`, { cache: 'no-store' })

      if (!res.ok || !active) {
        return
      }

      const next = (await res.json()) as IngestSummary

      setSummary(next)

      // Работа кончилась — у файлов сменились статусы и семантические типы.
      if (!hasActiveJobs(next)) {
        reloadAssets()
      }
    }, POLL_INTERVAL_MS)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [running, buildingId, reloadAssets])

  const handleStart = async () => {
    setStarting(true)

    const { ok, data } = await tzkJson<IngestJob[]>(`/objects/${buildingId}/ingest`, 'POST', {})

    if (ok) {
      toast.success(`Поставлено заданий: ${data?.length ?? 0}`)

      const { data: next } = await tzkFetch<IngestSummary>(`/objects/${buildingId}/ingest/summary`)

      if (next) {
        setSummary(next)
      }
    }

    setStarting(false)
  }

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <MaterialsUpload buildingId={buildingId} onUploaded={reloadAssets} />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <IngestProgress summary={summary} running={running} starting={starting} onStart={handleStart} />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <AssetsTable assets={assets} />
      </Grid>
    </Grid>
  )
}

export default MaterialsTab
