'use client'

// MUI Imports
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'

// Type Imports
import type { IngestSummary } from '@/types/apps/tzkTypes'

// Component Imports
import StatusChip from '../../../shared/StatusChip'
import { jobStatusMeta, stageLabels } from '../../../shared/labels'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

type Props = {
  summary: IngestSummary

  /** true, пока есть работа в очереди или в работе: сводка обновляется сама. */
  running: boolean
  starting: boolean
  onStart: () => void
}

const IngestProgress = ({ summary, running, starting, onStart }: Props) => {
  const totals = summary.stages.reduce(
    (acc, stage) => ({
      done: acc.done + stage.completed,
      failed: acc.failed + stage.failed,
      total: acc.total + stage.queued + stage.running + stage.completed + stage.failed
    }),
    { done: 0, failed: 0, total: 0 }
  )

  return (
    <Card>
      <CardHeader
        title='Обработка материалов'
        subheader={`Файлов в конвейере: ${summary.assets}`}
        action={
          <Button
            variant='contained'
            disabled={starting || running}
            startIcon={starting || running ? <i className='tabler-loader animate-spin' /> : <i className='tabler-player-play' />}
            onClick={onStart}
          >
            {running ? 'Идёт обработка…' : 'Обработать'}
          </Button>
        }
        sx={{ '& .MuiCardHeader-action': { alignSelf: 'center' } }}
      />
      <CardContent className='flex flex-col gap-4'>
        {totals.total === 0 ? (
          <Typography>Конвейер по этому объекту ещё не запускался.</Typography>
        ) : (
          <>
            <div className='flex items-center gap-4'>
              <LinearProgress
                variant='determinate'
                value={Math.round((totals.done / totals.total) * 100)}
                className='is-full bs-2'
                color={totals.failed > 0 ? 'error' : 'primary'}
              />
              <Typography className='font-medium' color='text.primary'>
                {`${totals.done} / ${totals.total}`}
              </Typography>
            </div>
            <div className='overflow-x-auto'>
              <table className={tableStyles.table}>
                <thead>
                  <tr>
                    <th>Стадия</th>
                    <th>В очереди</th>
                    <th>В работе</th>
                    <th>Готово</th>
                    <th>Ошибки</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.stages.map(stage => (
                    <tr key={stage.stage}>
                      <td>
                        <Typography color='text.primary'>{stageLabels[stage.stage] ?? stage.stage}</Typography>
                      </td>
                      <td>{stage.queued}</td>
                      <td>{stage.running}</td>
                      <td>{stage.completed}</td>
                      <td>
                        {stage.failed > 0 ? (
                          <StatusChip meta={{ ...jobStatusMeta.failed, label: String(stage.failed) }} />
                        ) : (
                          0
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default IngestProgress
