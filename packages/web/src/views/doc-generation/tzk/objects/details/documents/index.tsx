'use client'

// React Imports
import { useCallback, useEffect, useState } from 'react'

// MUI Imports
import Grid from '@mui/material/Grid'

// Third-party Imports
import { toast } from 'react-toastify'

// Type Imports
import type { DocumentJob, DocumentJobCreated, ObjectDataset } from '@/types/apps/tzkTypes'

// Component Imports
import DocumentHistoryTable from './DocumentHistoryTable'
import DocumentResult from './DocumentResult'
import GenerateDocument from './GenerateDocument'
import type { GenerateInput } from './GenerateDocument'
import { tzkFetch, tzkJson } from '../../../shared/api'

export type DocumentsTabProps = {
  buildingId: string

  /** История генераций объекта. */
  documents: DocumentJob[]

  /** Последняя версия датасета: финальная генерация возможна только по утверждённой. */
  dataset: ObjectDataset | null
}

const POLL_INTERVAL_MS = 2000

const DocumentsTab = ({ buildingId, documents: initialDocuments, dataset }: DocumentsTabProps) => {
  // States
  const [documents, setDocuments] = useState(initialDocuments)
  const [job, setJob] = useState<DocumentJob | null>(initialDocuments[0] ?? null)
  const [starting, setStarting] = useState(false)

  const jobId = job?.id
  const running = job?.status === 'queued' || job?.status === 'running'

  const reloadDocuments = useCallback(async () => {
    const { data } = await tzkFetch<DocumentJob[]>(`/documents?buildingId=${buildingId}`)

    if (data) {
      setDocuments(data)
    }
  }, [buildingId])

  // Пока задание в работе, состояние тянется само; тосты здесь только на исход.
  useEffect(() => {
    if (!running || !jobId) {
      return
    }

    let active = true

    const timer = setInterval(async () => {
      const res = await fetch(`/api/tzk/documents/${jobId}`, { cache: 'no-store' })

      if (!res.ok || !active) {
        return
      }

      const next = (await res.json()) as DocumentJob

      setJob(next)

      if (next.status === 'completed' || next.status === 'failed') {
        if (next.status === 'completed') {
          toast.success('Документ собран')
        } else {
          toast.error('Генерация не удалась')
        }

        reloadDocuments()
      }
    }, POLL_INTERVAL_MS)

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [running, jobId, reloadDocuments])

  const handleGenerate = async (input: GenerateInput) => {
    setStarting(true)

    const { ok, data } = await tzkJson<DocumentJobCreated>('/documents', 'POST', { buildingId, ...input })

    if (ok && data) {
      // Тот же вход даёт то же задание: бэкенд отдаёт уже собранный документ, а не собирает второй.
      if (data.status === 'completed') {
        toast.info('Документ с такими параметрами уже собран')
      } else {
        toast.success('Генерация запущена')
      }

      const { data: created } = await tzkFetch<DocumentJob>(`/documents/${data.documentJobId}`)

      if (created) {
        setJob(created)
      }

      reloadDocuments()
    }

    setStarting(false)
  }

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <GenerateDocument
          buildingId={buildingId}
          latestVersion={dataset?.version ?? null}
          starting={starting}
          running={running}
          onGenerate={handleGenerate}
        />
      </Grid>
      {job && (
        <Grid size={{ xs: 12 }}>
          <DocumentResult job={job} />
        </Grid>
      )}
      <Grid size={{ xs: 12 }}>
        <DocumentHistoryTable documents={documents} />
      </Grid>
    </Grid>
  )
}

export default DocumentsTab
