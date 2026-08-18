// MUI Imports
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'

// Type Imports
import type { Building, ExtractionResult, ObjectProgress } from '@/types/apps/tzkTypes'

// Component Imports
import StatusChip from '../../shared/StatusChip'
import { datasetStatusMeta } from '../../shared/labels'

type Props = {
  building: Building
  progress: ObjectProgress
  extractions: ExtractionResult[]
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className='flex items-center flex-wrap gap-x-2'>
    <Typography className='font-medium' color='text.primary'>
      {`${label}:`}
    </Typography>
    {children}
  </div>
)

const ObjectOverview = ({ building, progress, extractions }: Props) => {
  const pending = extractions.filter(extraction => extraction.reviewStatus === 'pending_review').length

  const blocking = extractions.filter(extraction =>
    (extraction.findings ?? []).some(finding => finding.severity === 'error' && !finding.obsoletedAt)
  ).length

  return (
    <Card>
      <CardContent className='flex flex-col gap-4'>
        <Typography variant='h5'>Об объекте</Typography>
        <Row label='Тип'>
          <Typography>{building.buildingType}</Typography>
        </Row>
        <Row label='Серия'>
          <Typography>{building.series}</Typography>
        </Row>
        <Row label='Год постройки'>
          <Typography>{building.yearBuilt}</Typography>
        </Row>
        <Row label='Этажей'>
          <Typography>{`${building.floors} (подземных ${building.undergroundFloors})`}</Typography>
        </Row>
        <Row label='Подъездов'>
          <Typography>{building.entrances}</Typography>
        </Row>
        <Row label='Квартир'>
          <Typography>{building.apartments}</Typography>
        </Row>
        <Row label='Состояние'>
          <Typography>{`${building.conditionState}, износ ${building.wearPercent}%`}</Typography>
        </Row>
        <Divider />
        <Typography variant='h5'>Готовность</Typography>
        <Row label='Материалов'>
          <Typography>{progress.assets}</Typography>
        </Row>
        <Row label='Извлечений на проверке'>
          <Typography>{pending}</Typography>
        </Row>
        {blocking > 0 && (
          <Row label='С блокирующими замечаниями'>
            <StatusChip meta={{ label: String(blocking), color: 'error' }} />
          </Row>
        )}
        <Row label='Датасет'>
          {progress.dataset ? (
            <>
              <Typography>{`v${progress.dataset.version}`}</Typography>
              <StatusChip meta={datasetStatusMeta[progress.dataset.status]} />
            </>
          ) : (
            <Typography>не собран</Typography>
          )}
        </Row>
      </CardContent>
    </Card>
  )
}

export default ObjectOverview
