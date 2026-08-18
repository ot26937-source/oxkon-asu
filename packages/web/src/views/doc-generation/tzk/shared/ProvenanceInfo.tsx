// MUI Imports
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'

// Type Imports
import type { ProvenanceEntry } from '@/types/apps/tzkTypes'

// Component Imports
import { provenanceMethodLabels } from './labels'

/**
 * Откуда взялось значение датасета: кто его поставил, насколько уверен и на какую
 * цитату опирался. Цитата — то, что инженер сверяет с оригиналом, поэтому она видна целиком.
 */
const ProvenanceInfo = ({ entry }: { entry?: ProvenanceEntry }) => {
  if (!entry) {
    return <Typography variant='body2'>Происхождение не записано</Typography>
  }

  return (
    <div className='flex flex-col gap-1'>
      <div className='flex flex-wrap items-center gap-2'>
        <Chip
          variant='tonal'
          size='small'
          color={entry.method === 'manual' ? 'success' : 'info'}
          label={provenanceMethodLabels[entry.method]}
        />
        {entry.confidence != null && (
          <Typography variant='body2'>{`уверенность ${Math.round(entry.confidence * 100)}%`}</Typography>
        )}
      </div>
      {entry.quote && (
        <Typography variant='body2' className='border-is pis-3 italic' color='text.primary'>
          {`«${entry.quote}»`}
        </Typography>
      )}
    </div>
  )
}

export default ProvenanceInfo
