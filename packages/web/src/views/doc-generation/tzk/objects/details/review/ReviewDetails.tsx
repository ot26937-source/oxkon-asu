'use client'

// MUI Imports
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Divider from '@mui/material/Divider'
import Grid from '@mui/material/Grid'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import StatusChip from '../../../shared/StatusChip'
import { reviewStatusMeta } from '../../../shared/labels'
import FindingsList from './FindingsList'
import PayloadEditor from './PayloadEditor'
import PayloadView from './PayloadView'
import SourcePreview from './SourcePreview'
import { activeFindings, effectivePayload, formatConfidence, reviewCategoryLabels, sourceLabel } from './helpers'
import type { ReviewRow } from './helpers'

type Props = {
  row: ReviewRow
  blocked: boolean
  busy: boolean
  editing: boolean
  comment: string

  /** Номер записи в текущей выборке очереди: инженер видит, сколько ещё осталось пройти. */
  position: string
  onComment: (comment: string) => void
  onAccept: () => void
  onReject: () => void
  onEditStart: () => void
  onEditCancel: () => void
  onEditSave: (patch: Record<string, unknown>) => void
  onPrev: () => void
  onNext: () => void
}

const Hotkey = ({ children }: { children: React.ReactNode }) => (
  <span className='pli-1 rounded bg-actionSelected font-mono'>{children}</span>
)

const ReviewDetails = ({
  row,
  blocked,
  busy,
  editing,
  comment,
  position,
  onComment,
  onAccept,
  onReject,
  onEditStart,
  onEditCancel,
  onEditSave,
  onPrev,
  onNext
}: Props) => {
  const { extraction, asset, category } = row
  const findings = activeFindings(extraction)
  const edited = extraction.reviewedPayload !== null

  // Снимок сверяют с ответом модели бок о бок; у текстового источника картинки нет,
  // и место лучше отдать длинному списку фактов.
  const hasImage = asset?.mime.startsWith('image/') ?? false

  return (
    <Card>
      <CardHeader
        title={reviewCategoryLabels[category]}
        subheader={sourceLabel(extraction, asset)}
        action={<StatusChip meta={reviewStatusMeta[extraction.reviewStatus]} />}
        sx={{ '& .MuiCardHeader-action': { alignSelf: 'center' } }}
      />
      <CardContent className='flex flex-col gap-4'>
        <div className='flex flex-wrap items-center gap-2'>
          <Typography variant='body2'>{`Уверенность модели: ${formatConfidence(extraction.confidence)}`}</Typography>
          <Typography variant='body2'>{`· промпт ${extraction.promptVersion}`}</Typography>
          <Typography variant='body2'>{`· схема ${extraction.schemaVersion}`}</Typography>
          <Typography variant='body2'>{`· ${position}`}</Typography>
        </div>

        <div className='flex flex-wrap items-center gap-4'>
          <Tooltip title={blocked ? 'Есть замечание уровня «Ошибка»: примите решение правкой или отклонением' : ''}>
            <span>
              <Button
                variant='contained'
                color='success'
                disabled={busy || blocked || editing}
                startIcon={<i className='tabler-check' />}
                onClick={onAccept}
              >
                Принять
              </Button>
            </span>
          </Tooltip>
          <Button
            variant='tonal'
            disabled={busy || editing}
            startIcon={<i className='tabler-pencil' />}
            onClick={onEditStart}
          >
            Поправить
          </Button>
          <Button
            variant='tonal'
            color='error'
            disabled={busy || editing}
            startIcon={<i className='tabler-x' />}
            onClick={onReject}
          >
            Отклонить
          </Button>
          <div className='flex items-center gap-2 mis-auto'>
            <Button variant='tonal' color='secondary' disabled={busy} onClick={onPrev}>
              <i className='tabler-chevron-up' />
            </Button>
            <Button variant='tonal' color='secondary' disabled={busy} onClick={onNext}>
              <i className='tabler-chevron-down' />
            </Button>
          </div>
        </div>

        <Typography variant='body2' className='flex flex-wrap items-center gap-2'>
          <Hotkey>A</Hotkey> принять
          <Hotkey>E</Hotkey> поправить
          <Hotkey>R</Hotkey> отклонить
          <Hotkey>↓</Hotkey> / <Hotkey>↑</Hotkey> следующая и предыдущая
        </Typography>

        <CustomTextField
          fullWidth
          label='Комментарий к решению'
          placeholder='Необязательно: почему принято, поправлено или отклонено'
          value={comment}
          onChange={e => onComment(e.target.value)}
        />

        {blocked && (
          <Alert severity='error'>
            {'Принять эту запись нельзя, пока на ней есть замечание уровня «Ошибка». Поправьте значение (кнопка ' +
              '«Поправить») или отклоните запись — после осознанного решения замечание перестаёт её блокировать.'}
          </Alert>
        )}
        {findings.length > 0 && <FindingsList findings={findings} />}
        {extraction.reviewComment && (
          <Alert severity='info' icon={<i className='tabler-message' />}>
            {`Комментарий проверки: ${extraction.reviewComment}`}
          </Alert>
        )}

        <Divider />

        <Grid container spacing={6}>
          <Grid size={{ xs: 12, md: hasImage ? 4 : 12 }}>
            <div className='sticky bs-fit' style={{ insetBlockStart: '1.5rem' }}>
              <SourcePreview extraction={extraction} asset={asset} />
            </div>
          </Grid>
          <Grid size={{ xs: 12, md: hasImage ? 8 : 12 }}>
            <div className='flex flex-col gap-3'>
              <Typography variant='h6'>{editing ? 'Правка инженера' : 'Предложение модели'}</Typography>
              {edited && !editing && (
                <Alert severity='info' icon={<i className='tabler-pencil' />}>
                  Показана правка инженера. Исходный ответ модели сохранён отдельно и не менялся.
                </Alert>
              )}
              {editing ? (
                <PayloadEditor
                  key={extraction.id}
                  category={category}
                  payload={effectivePayload(extraction)}
                  busy={busy}
                  onCancel={onEditCancel}
                  onSave={onEditSave}
                />
              ) : (
                <PayloadView category={category} payload={effectivePayload(extraction)} />
              )}
            </div>
          </Grid>
        </Grid>
      </CardContent>
    </Card>
  )
}

export default ReviewDetails
