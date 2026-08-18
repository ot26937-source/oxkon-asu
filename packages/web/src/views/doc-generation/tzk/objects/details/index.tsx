// React Imports
import type { ReactElement } from 'react'

// Next Imports
import dynamic from 'next/dynamic'

// MUI Imports
import Grid from '@mui/material/Grid'

// Type Imports
import type {
  Building,
  DatasetVersionSummary,
  DocumentJob,
  ExtractionResult,
  MediaAsset,
  ObjectDataset,
  ObjectProgress
} from '@/types/apps/tzkTypes'

// Component Imports
import ObjectDetailsHeader from './ObjectDetailsHeader'
import ObjectOverview from './ObjectOverview'
import ObjectTabs from './ObjectTabs'

const MaterialsTab = dynamic(() => import('@views/doc-generation/tzk/objects/details/materials'))
const ReviewTab = dynamic(() => import('@views/doc-generation/tzk/objects/details/review'))
const DatasetTab = dynamic(() => import('@views/doc-generation/tzk/objects/details/dataset'))
const DocumentsTab = dynamic(() => import('@views/doc-generation/tzk/objects/details/documents'))

export type ObjectDetailsProps = {
  building: Building
  progress: ObjectProgress
  assets: MediaAsset[]
  extractions: ExtractionResult[]
  dataset: ObjectDataset | null
  versions: DatasetVersionSummary[]
  documents: DocumentJob[]
}

const ObjectDetails = (props: ObjectDetailsProps) => {
  const { building, progress, assets, extractions, dataset, versions, documents } = props

  const tabContentList: { [key: string]: ReactElement } = {
    materials: <MaterialsTab buildingId={building.id} assets={assets} summary={progress.ingest} />,
    review: <ReviewTab buildingId={building.id} extractions={extractions} assets={assets} />,
    dataset: <DatasetTab buildingId={building.id} dataset={dataset} versions={versions} />,
    documents: <DocumentsTab buildingId={building.id} documents={documents} dataset={dataset} />
  }

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <ObjectDetailsHeader building={building} />
      </Grid>
      <Grid size={{ xs: 12, md: 4 }}>
        <ObjectOverview building={building} progress={progress} extractions={extractions} />
      </Grid>
      <Grid size={{ xs: 12, md: 8 }}>
        <ObjectTabs tabContentList={tabContentList} />
      </Grid>
    </Grid>
  )
}

export default ObjectDetails
