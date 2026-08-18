'use client'

// React Imports
import type { ReactNode } from 'react'

// MUI Imports
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'

// Type Imports
import type { DocumentJob } from '@/types/apps/tzkTypes'

// Component Imports
import StatusChip from '../../../shared/StatusChip'
import { documentModeLabels, formatBytes, jobStatusMeta } from '../../../shared/labels'

/** Отказ doc-render приходит строкой с JSON-хвостом; из него достаётся список претензий к датасету. */
const datasetErrors = (error: string): string[] | null => {
  const start = error.indexOf('{')

  if (start < 0) {
    return null
  }

  try {
    const body = JSON.parse(error.slice(start)) as { detail?: { errors?: unknown } }
    const errors = body.detail?.errors

    return Array.isArray(errors) && errors.length > 0 ? errors.map(String) : null
  } catch {
    return null
  }
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className='flex items-center flex-wrap gap-x-2'>
    <Typography className='font-medium' color='text.primary'>
      {`${label}:`}
    </Typography>
    {children}
  </div>
)

const DocumentResult = ({ job }: { job: DocumentJob }) => {
  const running = job.status === 'queued' || job.status === 'running'
  const warnings = job.warnings ?? []
  const invalidDataset = job.error ? datasetErrors(job.error) : null

  return (
    <Card>
      <CardHeader
        title='Документ'
        subheader={new Date(job.createdAt).toLocaleString('ru-RU')}
        action={<StatusChip meta={jobStatusMeta[job.status]} />}
        sx={{ '& .MuiCardHeader-action': { alignSelf: 'center' } }}
      />
      <CardContent className='flex flex-col gap-4'>
        {running && <LinearProgress className='is-full bs-2' />}
        <Row label='Режим'>
          <Typography>{documentModeLabels[job.mode]}</Typography>
        </Row>
        <Row label='Версия датасета'>
          <Typography>{`v${job.datasetVersion}`}</Typography>
        </Row>
        <Row label='Версия шаблона'>
          <Typography>{job.templateVersion ?? 'из образа doc-render'}</Typography>
        </Row>
        {/* Отпечаток фиксирует doc-render: по нему видно, каким файлом шаблона собран документ. */}
        {job.templateSha256 && (
          <Row label='Отпечаток шаблона'>
            <Typography className='font-mono' title={job.templateSha256}>
              {`${job.templateSha256.slice(0, 16)}…`}
            </Typography>
          </Row>
        )}
        {job.error && (
          <Alert severity='error'>
            <AlertTitle>Генерация не удалась</AlertTitle>
            {invalidDataset ? (
              <>
                {`Датасет v${job.datasetVersion} не прошёл проверку шаблона:`}
                <ul className='list-disc mis-4'>
                  {invalidDataset.map(error => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </>
            ) : (
              job.error
            )}
          </Alert>
        )}
        {warnings.length > 0 && (
          <Alert severity='warning'>
            <AlertTitle>{`Предупреждения генерации: ${warnings.length}`}</AlertTitle>
            <ul className='list-disc mis-4'>
              {warnings.map(warning => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </Alert>
        )}
        {job.artifacts.map(artifact => (
          <div
            key={artifact.type}
            className='flex flex-wrap items-center justify-between gap-4 border rounded plb-3 pli-4'
          >
            <div className='flex items-center gap-3'>
              <i
                className={artifact.type === 'pdf' ? 'tabler-file-type-pdf text-xl' : 'tabler-file-type-docx text-xl'}
              />
              <div className='flex flex-col'>
                <Typography className='font-medium' color='text.primary'>
                  {`${artifact.type.toUpperCase()}, ${formatBytes(artifact.bytes)}`}
                </Typography>
                <Typography variant='body2' className='font-mono' title={artifact.sha256}>
                  {`sha256 ${artifact.sha256.slice(0, 16)}…`}
                </Typography>
              </div>
            </div>
            {/* Ссылка временная: бэкенд подписывает её на час при каждом чтении задания. */}
            <Button
              component='a'
              href={artifact.presignedUrl}
              target='_blank'
              rel='noreferrer'
              variant='tonal'
              startIcon={<i className='tabler-download' />}
            >
              Скачать
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default DocumentResult
