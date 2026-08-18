// MUI Imports
import Chip from '@mui/material/Chip'

// Type Imports
import type { StatusMeta } from './labels'

/** Подпись и цвет берутся из словарей раздела (labels.ts), чтобы статусы везде выглядели одинаково. */
const StatusChip = ({ meta }: { meta: StatusMeta }) => (
  <Chip variant='tonal' size='small' label={meta.label} color={meta.color} />
)

export default StatusChip
