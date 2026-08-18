// Component Imports
import ObjectListTable from '@views/doc-generation/tzk/objects/list/ObjectListTable'
import type { ObjectRow } from '@views/doc-generation/tzk/objects/list/ObjectListTable'

// Service Imports
import { getObjectProgress, listBuildings } from '@/services/tzk'

const TzkObjectsPage = async () => {
  const buildings = await listBuildings()

  const rows: ObjectRow[] = await Promise.all(
    buildings.map(async building => ({ building, progress: await getObjectProgress(building.id) }))
  )

  return <ObjectListTable rows={rows} />
}

export default TzkObjectsPage
