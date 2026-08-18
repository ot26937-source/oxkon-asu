'use client'

// MUI Imports
import Grid from '@mui/material/Grid'

// Type Imports
import type { FieldSpec } from './fields'

// Component Imports
import FieldRow from './FieldRow'

/** Поля раздела; prefix задан для записи массива (constructions[0]) и пуст для корневых полей. */
const FieldGrid = ({ fields, prefix = '' }: { fields: FieldSpec[]; prefix?: string }) => (
  <Grid container spacing={5}>
    {fields.map(spec => (
      <Grid key={spec.path} size={{ xs: 12, md: spec.wide ? 12 : 6 }}>
        <FieldRow spec={spec} path={prefix ? `${prefix}.${spec.path}` : spec.path} />
      </Grid>
    ))}
  </Grid>
)

export default FieldGrid
