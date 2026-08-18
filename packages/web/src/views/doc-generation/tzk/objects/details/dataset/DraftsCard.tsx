'use client'

// React Imports
import { useEffect, useState } from 'react'

// MUI Imports
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'

// Component Imports
import StatusChip from '../../../shared/StatusChip'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

/** Ответ POST /objects/:id/drafts (DraftReportDto бэкенда). */
export type DraftReport = {
  version: number
  promptVersion: string
  items: {
    key: string
    field: 'description' | 'recommendation'
    status: 'drafted' | 'refused' | 'reviewed' | 'stale'
    extractionId?: string
    reason?: string
    issues?: string[]
    uncovered?: string[]
  }[]
}

const fieldLabels = { description: 'Описание', recommendation: 'Рекомендация' } as const

const draftStatusMeta = {
  drafted: { label: 'Написан', color: 'info' },
  refused: { label: 'Отказ', color: 'secondary' },
  reviewed: { label: 'Уже проверен', color: 'success' },
  stale: { label: 'Устарел', color: 'warning' }
} as const

type Props = {
  version: number
  running: boolean
  disabled: boolean
  report: DraftReport | null
  onRun: () => void
}

const DraftsCard = ({ version, running, disabled, report, onRun }: Props) => {
  // States
  const [elapsed, setElapsed] = useState(0)

  // Запрос синхронный и долгий: без счётчика непонятно, жив ли он.
  useEffect(() => {
    if (!running) {
      return
    }

    setElapsed(0)

    const timer = setInterval(() => setElapsed(previous => previous + 1), 1000)

    return () => clearInterval(timer)
  }, [running])

  return (
    <Card>
      <CardHeader
        title='Черновики разделов'
        subheader='Модель пишет описание и рекомендацию по конструкциям версии'
        action={
          <Button
            variant='tonal'
            color='secondary'
            disabled={disabled || running}
            startIcon={<i className={running ? 'tabler-loader animate-spin' : 'tabler-pencil'} />}
            onClick={onRun}
          >
            {running ? 'Пишет…' : `Написать по v${version}`}
          </Button>
        }
        sx={{ '& .MuiCardHeader-action': { alignSelf: 'center' } }}
      />
      <CardContent className='flex flex-col gap-4'>
        <Alert severity='info'>
          Запрос синхронный и идёт несколько минут: соединение держится до конца работы модели. Не закрывайте вкладку и
          не запускайте повторно — кнопка заблокирована до ответа. Черновики попадают не в датасет, а на вкладку
          «Проверка»: в датасет они войдут только после приёмки инженером.
        </Alert>
        {running && (
          <div className='flex items-center gap-4'>
            <LinearProgress className='is-full bs-2' />
            <Typography className='font-medium' color='text.primary'>
              {`${elapsed} с`}
            </Typography>
          </div>
        )}
        {report && (
          <div className='overflow-x-auto'>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th>Конструкция</th>
                  <th>Поле</th>
                  <th>Результат</th>
                  <th>Замечания</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map(item => (
                  <tr key={`${item.key}-${item.field}`}>
                    <td>
                      <Typography color='text.primary'>{item.key}</Typography>
                    </td>
                    <td>{fieldLabels[item.field]}</td>
                    <td>
                      <StatusChip meta={draftStatusMeta[item.status]} />
                    </td>
                    <td>
                      <Typography>
                        {[item.reason, ...(item.issues ?? []), ...(item.uncovered ?? [])].filter(Boolean).join('; ') ||
                          '—'}
                      </Typography>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default DraftsCard
