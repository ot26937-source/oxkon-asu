'use client'

// React Imports
import { useEffect, useState } from 'react'

// MUI Imports
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Grid from '@mui/material/Grid'
import MenuItem from '@mui/material/MenuItem'

// Type Imports
import type { DatasetVersionSummary, DocumentMode, DocumentTemplate, TemplateVersion } from '@/types/apps/tzkTypes'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import { tzkFetch } from '../../../shared/api'
import { datasetStatusMeta, documentModeLabels } from '../../../shared/labels'

/** Версия шаблона не пиннится: бэкенд возьмёт активную из реестра. */
const LATEST = 'latest'

export type GenerateInput = {
  templateKey: string
  templateVersion?: string
  datasetVersion: number
  mode: DocumentMode
}

type Props = {
  buildingId: string

  /** Последняя версия датасета: с неё начинается выбор. */
  latestVersion: number | null
  starting: boolean

  /** true, пока собирается предыдущий документ. */
  running: boolean
  onGenerate: (input: GenerateInput) => void
}

const GenerateDocument = ({ buildingId, latestVersion, starting, running, onGenerate }: Props) => {
  // States
  const [templates, setTemplates] = useState<DocumentTemplate[]>([])
  const [templateVersions, setTemplateVersions] = useState<TemplateVersion[]>([])
  const [datasetVersions, setDatasetVersions] = useState<DatasetVersionSummary[]>([])
  const [templateKey, setTemplateKey] = useState('')
  const [templateVersion, setTemplateVersion] = useState(LATEST)
  const [datasetVersion, setDatasetVersion] = useState(latestVersion ?? 0)
  const [mode, setMode] = useState<DocumentMode>('draft')

  // Реестр шаблонов и версии датасета приходят из бэкенда, серверная страница их не передаёт.
  useEffect(() => {
    const load = async () => {
      const [templatesResponse, datasetsResponse] = await Promise.all([
        tzkFetch<DocumentTemplate[]>('/templates'),
        tzkFetch<DatasetVersionSummary[]>(`/objects/${buildingId}/dataset/versions`)
      ])

      if (templatesResponse.data) {
        setTemplates(templatesResponse.data)
        setTemplateKey(templatesResponse.data[0]?.key ?? '')
      }

      if (datasetsResponse.data) {
        setDatasetVersions(datasetsResponse.data)
      }
    }

    load()
  }, [buildingId])

  useEffect(() => {
    if (!templateKey) {
      return
    }

    tzkFetch<TemplateVersion[]>(`/templates/${templateKey}/versions`).then(({ data }) => {
      setTemplateVersions(data ?? [])
      setTemplateVersion(LATEST)
    })
  }, [templateKey])

  const selected = datasetVersions.find(version => version.version === datasetVersion) ?? null
  const approved = selected?.status === 'approved'

  // Чистовик по черновой версии бэкенд отклонит, поэтому режим сбрасывается вместе с выбором версии.
  useEffect(() => {
    if (!approved) {
      setMode('draft')
    }
  }, [approved])

  const handleGenerate = () => {
    onGenerate({
      templateKey,
      ...(templateVersion === LATEST ? {} : { templateVersion }),
      datasetVersion,
      mode
    })
  }

  return (
    <Card>
      <CardHeader
        title='Генерация документа'
        subheader='Черновик собирается по любой версии датасета, финальный — только по утверждённой'
      />
      <CardContent>
        <Grid container spacing={6}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <CustomTextField
              select
              fullWidth
              label='Шаблон'
              value={templateKey}
              onChange={e => setTemplateKey(e.target.value)}
            >
              {templates.map(template => (
                <MenuItem key={template.key} value={template.key}>
                  {template.name}
                </MenuItem>
              ))}
            </CustomTextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <CustomTextField
              select
              fullWidth
              label='Версия шаблона'
              value={templateVersion}
              onChange={e => setTemplateVersion(e.target.value)}
              helperText={
                templateVersions.length === 0
                  ? 'В реестре нет опубликованных версий — документ соберётся шаблоном из образа doc-render'
                  : undefined
              }
            >
              <MenuItem value={LATEST}>Актуальная</MenuItem>
              {templateVersions.map(version => (
                <MenuItem key={version.id} value={version.version}>
                  {version.status === 'deprecated' ? `${version.version} (устарела)` : version.version}
                </MenuItem>
              ))}
            </CustomTextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <CustomTextField
              select
              fullWidth
              label='Версия датасета'
              value={datasetVersions.length > 0 ? datasetVersion : ''}
              onChange={e => setDatasetVersion(Number(e.target.value))}
              disabled={datasetVersions.length === 0}
            >
              {datasetVersions.map(version => (
                <MenuItem key={version.version} value={version.version}>
                  {`v${version.version} — ${datasetStatusMeta[version.status].label}`}
                </MenuItem>
              ))}
            </CustomTextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <CustomTextField
              select
              fullWidth
              label='Режим'
              value={mode}
              onChange={e => setMode(e.target.value as DocumentMode)}
            >
              <MenuItem value='draft'>{documentModeLabels.draft}</MenuItem>
              <MenuItem value='final' disabled={!approved}>
                {documentModeLabels.final}
              </MenuItem>
            </CustomTextField>
          </Grid>
          <Grid size={{ xs: 12 }}>
            {datasetVersions.length === 0 ? (
              <Alert severity='info'>
                Датасет объекта ещё не собран — соберите его на вкладке «Датасет», генерировать пока нечего.
              </Alert>
            ) : approved ? (
              <Alert severity='success'>{`Версия v${datasetVersion} утверждена — доступен финальный документ.`}</Alert>
            ) : (
              <Alert severity='warning'>
                {`Версия v${datasetVersion} — черновик, поэтому режим «Финальный» недоступен: финальный документ собирается только по утверждённой версии. Утвердите её на вкладке «Датасет» или выберите утверждённую версию.`}
              </Alert>
            )}
          </Grid>
          <Grid size={{ xs: 12 }}>
            <Button
              variant='contained'
              disabled={!templateKey || !datasetVersion || starting || running}
              startIcon={
                starting || running ? <i className='tabler-loader animate-spin' /> : <i className='tabler-file-text' />
              }
              onClick={handleGenerate}
            >
              {running ? 'Идёт генерация…' : 'Сгенерировать'}
            </Button>
          </Grid>
        </Grid>
      </CardContent>
    </Card>
  )
}

export default GenerateDocument
