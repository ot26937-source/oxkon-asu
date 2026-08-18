// MUI Imports
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import Typography from '@mui/material/Typography'

// Type Imports
import type { Finding } from '@/types/apps/tzkTypes'

// Component Imports
import { passportFieldLabels } from '../../../shared/labels'
import { parseConflict } from './helpers'

/** Расхождение источников: прочтения показываются по отдельности — выбирать между ними инженеру. */
const Conflict = ({ issue }: { issue: string }) => {
  const parsed = parseConflict(issue)

  if (!parsed) {
    return <Typography color='inherit'>{issue}</Typography>
  }

  return (
    <div className='flex flex-col gap-2'>
      <Typography color='inherit'>{parsed.intro}</Typography>
      {parsed.variants.map((variant, index) => (
        <div key={index} className='flex flex-col gap-1 p-3 rounded bg-backgroundPaper'>
          <Typography className='font-medium' color='text.primary'>
            {variant.value}
          </Typography>
          {variant.evidence && (
            <Typography variant='body2' className='italic'>
              {`«${variant.evidence}»`}
            </Typography>
          )}
        </div>
      ))}
    </div>
  )
}

const FindingsList = ({ findings }: { findings: Finding[] }) => (
  <div className='flex flex-col gap-4'>
    {findings.map((finding, index) => (
      <Alert key={index} severity={finding.severity === 'warn' ? 'warning' : finding.severity}>
        <AlertTitle>{finding.path ? (passportFieldLabels[finding.path] ?? finding.path) : 'Запись целиком'}</AlertTitle>
        <Conflict issue={finding.issue} />
        {finding.suggestion && (
          <Typography variant='body2' color='inherit' className='mbs-2'>
            {`Что делать: ${finding.suggestion}`}
          </Typography>
        )}
      </Alert>
    ))}
  </div>
)

export default FindingsList
