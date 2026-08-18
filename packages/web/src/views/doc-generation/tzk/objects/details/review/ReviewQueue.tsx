'use client'

// MUI Imports
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'

// Third-party Imports
import classnames from 'classnames'

// Type Imports
import type { ReviewStatus } from '@/types/apps/tzkTypes'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import StatusChip from '../../../shared/StatusChip'
import { reviewStatusMeta } from '../../../shared/labels'
import { activeFindings, formatConfidence, reviewCategoryLabels, sourceLabel } from './helpers'
import type { ReviewCategory, ReviewRow } from './helpers'

type Props = {
  rows: ReviewRow[]
  selectedId: string | null

  /** Сколько записей объекта ещё ждут решения — счётчик работы, а не длины списка. */
  pending: number
  status: ReviewStatus | 'all'
  category: ReviewCategory | 'all'
  onStatusChange: (status: ReviewStatus | 'all') => void
  onCategoryChange: (category: ReviewCategory | 'all') => void
  onSelect: (id: string) => void
}

const ReviewQueue = ({
  rows,
  selectedId,
  pending,
  status,
  category,
  onStatusChange,
  onCategoryChange,
  onSelect
}: Props) => (
  <Card>
    <CardHeader title='Очередь проверки' subheader={`Осталось на проверке: ${pending}`} />
    <div className='flex flex-col gap-4 p-6'>
      <CustomTextField
        select
        fullWidth
        label='Статус'
        value={status}
        onChange={e => onStatusChange(e.target.value as ReviewStatus | 'all')}
      >
        <MenuItem value='all'>Все</MenuItem>
        {Object.entries(reviewStatusMeta).map(([value, meta]) => (
          <MenuItem key={value} value={value}>
            {meta.label}
          </MenuItem>
        ))}
      </CustomTextField>
      <CustomTextField
        select
        fullWidth
        label='Тип записи'
        value={category}
        onChange={e => onCategoryChange(e.target.value as ReviewCategory | 'all')}
      >
        <MenuItem value='all'>Все</MenuItem>
        {Object.entries(reviewCategoryLabels).map(([value, label]) => (
          <MenuItem key={value} value={value}>
            {label}
          </MenuItem>
        ))}
      </CustomTextField>
    </div>
    <Divider />
    <div className='flex flex-col max-bs-[720px] overflow-y-auto'>
      {rows.length === 0 && <Typography className='p-6'>Записей с такими условиями нет.</Typography>}
      {rows.map(row => {
        const findings = activeFindings(row.extraction)
        const errors = findings.filter(finding => finding.severity === 'error').length
        const warnings = findings.length - errors

        return (
          <div
            key={row.extraction.id}
            onClick={() => onSelect(row.extraction.id)}
            className={classnames('flex flex-col gap-1 plb-3 pli-6 cursor-pointer border-be', {
              'bg-primaryLight': row.extraction.id === selectedId,
              'border-is-4 border-error': errors > 0
            })}
          >
            <Typography className='font-medium' color='text.primary'>
              {reviewCategoryLabels[row.category]}
            </Typography>
            <Typography variant='body2' className='truncate'>
              {sourceLabel(row.extraction, row.asset)}
            </Typography>
            <div className='flex flex-wrap items-center gap-2'>
              <StatusChip meta={reviewStatusMeta[row.extraction.reviewStatus]} />
              {row.extraction.confidence != null && (
                <Typography variant='body2'>{`уверенность ${formatConfidence(row.extraction.confidence)}`}</Typography>
              )}
              {errors > 0 && <Chip variant='tonal' size='small' color='error' label={`ошибок: ${errors}`} />}
              {warnings > 0 && <Chip variant='tonal' size='small' color='warning' label={`замечаний: ${warnings}`} />}
            </div>
          </div>
        )
      })}
    </div>
  </Card>
)

export default ReviewQueue
