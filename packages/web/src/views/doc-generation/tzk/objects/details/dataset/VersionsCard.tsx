'use client'

// MUI Imports
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Typography from '@mui/material/Typography'

// Type Imports
import type { CriticReport, DatasetVersionSummary, ObjectDataset, ValidationReport } from '@/types/apps/tzkTypes'

// Component Imports
import StatusChip from '../../../shared/StatusChip'
import { datasetStatusMeta, severityMeta } from '../../../shared/labels'
import { normalizeReportPath } from './paths'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

type Props = {
  versions: DatasetVersionSummary[]

  /** Показанная сейчас версия. */
  current: ObjectDataset

  /** Идущее действие: пока оно не кончилось, кнопки заблокированы все разом. */
  busy: string | null
  report: ValidationReport | null
  critic: CriticReport | null
  onSelect: (version: number) => void
  onRebuild: () => void
  onCritic: () => void
  onApprove: () => void
}

const VersionsCard = ({ versions, current, busy, report, critic, onSelect, onRebuild, onCritic, onApprove }: Props) => {
  const approved = current.status === 'approved'

  // Утверждается только последняя версия: утвердить старую, когда поверх неё уже есть правки, — ошибка.
  const isLatest = versions.every(version => version.version <= current.version)

  return (
    <Card>
      <CardHeader
        title='Версии датасета'
        subheader='Версии только добавляются: правка создаёт новую, утверждённую изменить нельзя'
      />
      <CardContent className='flex flex-col gap-6'>
        <div className='flex flex-wrap gap-4'>
          <Button
            variant='tonal'
            color='secondary'
            disabled={busy !== null}
            startIcon={<i className={busy === 'rebuild' ? 'tabler-loader animate-spin' : 'tabler-refresh'} />}
            onClick={onRebuild}
          >
            Пересобрать из принятых извлечений
          </Button>
          <Button
            variant='tonal'
            color='secondary'
            disabled={busy !== null}
            startIcon={<i className={busy === 'critic' ? 'tabler-loader animate-spin' : 'tabler-alert-triangle'} />}
            onClick={onCritic}
          >
            Проверить на противоречия
          </Button>
          <Button
            variant='contained'
            disabled={busy !== null || approved || !isLatest}
            startIcon={<i className={busy === 'approve' ? 'tabler-loader animate-spin' : 'tabler-check'} />}
            onClick={onApprove}
          >
            {approved ? `v${current.version} утверждена` : `Утвердить v${current.version}`}
          </Button>
        </div>
        <div className='overflow-x-auto'>
          <table className={tableStyles.table}>
            <thead>
              <tr>
                <th>Версия</th>
                <th>Статус</th>
                <th>Автор</th>
                <th>Создана</th>
                <th>Основана на</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {versions.map(version => (
                <tr key={version.version}>
                  <td>
                    <Typography color='text.primary' className='font-medium'>
                      {`v${version.version}`}
                    </Typography>
                  </td>
                  <td>
                    <StatusChip meta={datasetStatusMeta[version.status]} />
                  </td>
                  <td>
                    <Typography>{version.createdBy ?? 'не указан'}</Typography>
                  </td>
                  <td>
                    <Typography>{new Date(version.createdAt).toLocaleString('ru-RU')}</Typography>
                  </td>
                  <td>
                    <Typography>{version.basedOnVersion ? `v${version.basedOnVersion}` : '—'}</Typography>
                  </td>
                  <td>
                    {version.version === current.version ? (
                      <Typography color='primary.main'>показана</Typography>
                    ) : (
                      <Button
                        size='small'
                        variant='tonal'
                        disabled={busy !== null}
                        onClick={() => onSelect(version.version)}
                      >
                        Открыть
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report && !report.ok && (
          <Alert severity='error'>
            <AlertTitle>{`Версия v${current.version} не утверждена: датасет неполон`}</AlertTitle>
            {report.missing.length > 0 && (
              <>
                <Typography className='font-medium' color='text.primary'>
                  Не заполнено (поля подсвечены в форме):
                </Typography>
                <ul className='mis-4'>
                  {report.missing.map(path => (
                    <li key={path}>{normalizeReportPath(path)}</li>
                  ))}
                </ul>
              </>
            )}
            {report.errors.length > 0 && (
              <>
                <Typography className='font-medium' color='text.primary'>
                  Ошибки данных:
                </Typography>
                <ul className='mis-4'>
                  {report.errors.map(error => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </>
            )}
          </Alert>
        )}
        {critic && (
          <Alert severity={critic.findings.length > 0 ? 'warning' : 'success'}>
            <AlertTitle>{`Проверка версии v${critic.version}: замечаний ${critic.findings.length}`}</AlertTitle>
            {critic.findings.length === 0 ? (
              <Typography>Противоречий не найдено.</Typography>
            ) : (
              <div className='flex flex-col gap-2'>
                <Typography>{`Замечания разосланы на извлечения: ${critic.attached}. Разбор — на вкладке «Проверка».`}</Typography>
                {critic.findings.map(finding => (
                  <div key={`${finding.path}-${finding.issue}`} className='flex flex-wrap items-center gap-2'>
                    <StatusChip meta={severityMeta[finding.severity]} />
                    <Typography color='text.primary' className='font-medium'>
                      {finding.path}
                    </Typography>
                    <Typography>{finding.issue}</Typography>
                    {finding.suggestion && <Typography color='text.disabled'>{finding.suggestion}</Typography>}
                  </div>
                ))}
              </div>
            )}
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}

export default VersionsCard
