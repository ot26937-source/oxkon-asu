// Next Imports
import { redirect } from 'next/navigation'

// Component Imports
import ObjectDetails from '@views/doc-generation/tzk/objects/details'

// Service Imports
import {
  getBuilding,
  getDataset,
  getIngestSummary,
  listAssets,
  listDatasetVersions,
  listDocuments,
  listExtractions
} from '@/services/tzk'

const TzkObjectPage = async (props: { params: Promise<{ buildingId: string }> }) => {
  const { buildingId } = await props.params

  const building = await getBuilding(buildingId)

  if (!building) {
    redirect('/not-found')
  }

  const [assets, ingest, dataset, versions, extractions, documents] = await Promise.all([
    listAssets(buildingId),
    getIngestSummary(buildingId),
    getDataset(buildingId),
    listDatasetVersions(buildingId),
    listExtractions(buildingId),
    listDocuments(buildingId)
  ])

  return (
    <ObjectDetails
      building={building}
      progress={{
        assets: assets.length,
        ingest,
        dataset: dataset ? { version: dataset.version, status: dataset.status } : null
      }}
      assets={assets}
      extractions={extractions}
      dataset={dataset}
      versions={versions}
      documents={documents}
    />
  )
}

export default TzkObjectPage
