'use client'

// React Imports
import { useCallback, useMemo, useState } from 'react'

// Next Imports
import { useRouter } from 'next/navigation'

// MUI Imports
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Grid from '@mui/material/Grid'
import Typography from '@mui/material/Typography'

// Third-party Imports
import { toast } from 'react-toastify'

// Type Imports
import type { CriticReport, DatasetVersionSummary, ObjectDataset, ValidationReport } from '@/types/apps/tzkTypes'
import type { DraftReport } from './DraftsCard'

// Component Imports
import DraftsCard from './DraftsCard'
import EditorContext from './EditorContext'
import FieldGrid from './FieldGrid'
import ItemsSection from './ItemsSection'
import PatchPreviewDialog from './PatchPreviewDialog'
import Section from './Section'
import VersionsCard from './VersionsCard'
import { FORM_SECTIONS } from './fields'
import { buildPatch, normalizeReportPath } from './paths'
import { tzkFetch, tzkJson } from '../../../shared/api'

export type DatasetTabProps = {
  buildingId: string

  /** Последняя версия датасета; null — датасет ещё не собирали. */
  dataset: ObjectDataset | null
  versions: DatasetVersionSummary[]
}

const DatasetTab = ({ buildingId, dataset, versions }: DatasetTabProps) => {
  // States
  const [current, setCurrent] = useState(dataset)
  const [versionList, setVersionList] = useState(versions)
  const [edits, setEdits] = useState<Record<string, unknown>>({})
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [report, setReport] = useState<ValidationReport | null>(null)
  const [critic, setCritic] = useState<CriticReport | null>(null)
  const [drafts, setDrafts] = useState<DraftReport | null>(null)

  /** Утверждённая версия открыта на правку: сохранение создаст новую. */
  const [unlocked, setUnlocked] = useState(false)

  // Hooks
  const router = useRouter()

  const setEdit = useCallback((path: string, value: unknown) => {
    setEdits(previous => ({ ...previous, [path]: value }))
  }, [])

  const resetEdit = useCallback((path: string) => {
    setEdits(previous => {
      const next = { ...previous }

      delete next[path]

      return next
    })
  }, [])

  // Vars
  const latest = versionList.reduce((max, version) => Math.max(max, version.version), current?.version ?? 0)
  const isLatest = current?.version === latest
  const approved = current?.status === 'approved'
  const readOnly = !current || busy !== null || !isLatest || (approved && !unlocked)
  const pending = Object.keys(edits)

  const editor = useMemo(
    () => ({
      data: current?.data ?? {},
      provenance: current?.provenance ?? {},
      edits,
      setEdit,
      resetEdit,
      readOnly,
      missing: (report?.missing ?? []).map(normalizeReportPath)
    }),
    [current, edits, setEdit, resetEdit, readOnly, report]
  )

  // Список версий и карточка «Готовность» слева живут на сервере — после новой версии их надо пересобрать.
  const applyVersion = async (next: ObjectDataset) => {
    setCurrent(next)
    setEdits({})
    setUnlocked(false)
    setReport(null)
    setCritic(null)

    const { data } = await tzkFetch<DatasetVersionSummary[]>(`/objects/${buildingId}/dataset/versions`)

    if (data) {
      setVersionList(data)
    }

    router.refresh()
  }

  const handleSave = async () => {
    if (!current) {
      return
    }

    setBusy('save')

    const { ok, data } = await tzkJson<ObjectDataset>(
      `/objects/${buildingId}/dataset`,
      'PATCH',
      buildPatch(current.data, edits)
    )

    if (ok && data) {
      toast.success(`Создана версия v${data.version}`)
      setPreview(false)
      await applyVersion(data)
    }

    setBusy(null)
  }

  const handleSelect = async (version: number) => {
    if (pending.length > 0) {
      toast.error('Сначала сохраните или отмените правки')

      return
    }

    setBusy('select')

    const { data } = await tzkFetch<ObjectDataset>(`/objects/${buildingId}/dataset?version=${version}`)

    if (data) {
      setCurrent(data)
      setUnlocked(false)
      setReport(null)
      setCritic(null)
    }

    setBusy(null)
  }

  const handleRebuild = async () => {
    setBusy('rebuild')

    const { ok, data } = await tzkJson<ObjectDataset>(`/objects/${buildingId}/dataset/rebuild`, 'POST')

    if (ok && data) {
      toast.success(`Собрана версия v${data.version}`)
      await applyVersion(data)
    }

    setBusy(null)
  }

  const handleCritic = async () => {
    if (!current) {
      return
    }

    setBusy('critic')

    const { ok, data } = await tzkJson<CriticReport>(`/objects/${buildingId}/dataset/critic`, 'POST', {
      version: current.version
    })

    if (ok && data) {
      setCritic(data)
      toast.success(`Проверка завершена: замечаний ${data.findings.length}`)
    }

    setBusy(null)
  }

  /** 422 приходит отчётом о полноте: это чек-лист работы инженера, а не просто отказ. */
  const handleApprove = async () => {
    if (!current) {
      return
    }

    setBusy('approve')

    const { ok, status, data } = await tzkJson<ObjectDataset | ValidationReport>(
      `/objects/${buildingId}/dataset/approve`,
      'POST',
      { version: current.version }
    )

    if (ok && data) {
      setCurrent(data as ObjectDataset)
      setReport(null)

      const { data: list } = await tzkFetch<DatasetVersionSummary[]>(`/objects/${buildingId}/dataset/versions`)

      if (list) {
        setVersionList(list)
      }

      toast.success(`Версия v${current.version} утверждена`)
      router.refresh()
    } else if (status === 422 && data) {
      setReport(data as ValidationReport)
    }

    setBusy(null)
  }

  const handleDrafts = async () => {
    if (!current) {
      return
    }

    setBusy('drafts')
    setDrafts(null)

    const { ok, data } = await tzkJson<DraftReport>(`/objects/${buildingId}/drafts`, 'POST', {
      version: current.version
    })

    if (ok && data) {
      setDrafts(data)
      toast.success(`Черновиков написано: ${data.items.filter(item => item.status === 'drafted').length}`)
    }

    setBusy(null)
  }

  if (!current) {
    return (
      <Card>
        <CardHeader title='Датасет объекта' subheader='Данные, по которым выпускается документ' />
        <CardContent className='flex flex-col items-start gap-4'>
          <Typography>
            Датасет ещё не собирали. Первая версия собирается из извлечений, принятых на вкладке «Проверка».
          </Typography>
          <Button
            variant='contained'
            disabled={busy !== null}
            startIcon={<i className={busy ? 'tabler-loader animate-spin' : 'tabler-refresh'} />}
            onClick={handleRebuild}
          >
            Собрать из принятых извлечений
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <VersionsCard
          versions={versionList}
          current={current}
          busy={busy}
          report={report}
          critic={critic}
          onSelect={handleSelect}
          onRebuild={handleRebuild}
          onCritic={handleCritic}
          onApprove={handleApprove}
        />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <DraftsCard
          version={current.version}
          running={busy === 'drafts'}
          disabled={busy !== null}
          report={drafts}
          onRun={handleDrafts}
        />
      </Grid>
      {!isLatest && (
        <Grid size={{ xs: 12 }}>
          <Alert
            severity='info'
            action={
              <Button size='small' onClick={() => handleSelect(latest)}>
                {`К версии v${latest}`}
              </Button>
            }
          >
            {`Показана версия v${current.version} из ${latest}. Править можно только последнюю версию.`}
          </Alert>
        </Grid>
      )}
      {isLatest && approved && (
        <Grid size={{ xs: 12 }}>
          <Alert
            severity='success'
            action={
              !unlocked && (
                <Button size='small' onClick={() => setUnlocked(true)}>
                  Править
                </Button>
              )
            }
          >
            <AlertTitle>{`Версия v${current.version} утверждена`}</AlertTitle>
            {unlocked
              ? `Данные утверждённой версии неизменны: правка создаст новую версию v${current.version + 1} со статусом «Черновик».`
              : 'Данные утверждённой версии неизменны — по ней выпускается финальный документ. Правка возможна только созданием новой версии.'}
          </Alert>
        </Grid>
      )}
      {pending.length > 0 && (
        <Grid size={{ xs: 12 }}>
          <Card>
            <CardContent className='flex flex-wrap items-center justify-between gap-4'>
              <Typography color='text.primary'>
                {`Несохранённых правок: ${pending.length}. Они станут новой версией v${latest + 1}.`}
              </Typography>
              <div className='flex flex-wrap gap-4'>
                <Button variant='tonal' color='secondary' disabled={busy !== null} onClick={() => setEdits({})}>
                  Отменить все
                </Button>
                <Button variant='contained' disabled={busy !== null} onClick={() => setPreview(true)}>
                  Просмотреть и сохранить
                </Button>
              </div>
            </CardContent>
          </Card>
        </Grid>
      )}
      <Grid size={{ xs: 12 }}>
        <EditorContext.Provider value={editor}>
          {FORM_SECTIONS.map(section =>
            'basePath' in section ? (
              <ItemsSection key={section.key} spec={section} />
            ) : (
              <Section key={section.key} title={section.title} defaultExpanded={section.key === 'object'}>
                <FieldGrid fields={section.fields} />
              </Section>
            )
          )}
        </EditorContext.Provider>
      </Grid>
      <PatchPreviewDialog
        open={preview}
        onClose={() => setPreview(false)}
        data={current.data}
        edits={edits}
        nextVersion={latest + 1}
        saving={busy === 'save'}
        onSave={handleSave}
        onReset={resetEdit}
      />
    </Grid>
  )
}

export default DatasetTab
