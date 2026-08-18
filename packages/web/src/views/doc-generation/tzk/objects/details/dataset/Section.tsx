'use client'

// React Imports
import type { ReactNode } from 'react'

// MUI Imports
import Accordion from '@mui/material/Accordion'
import AccordionDetails from '@mui/material/AccordionDetails'
import AccordionSummary from '@mui/material/AccordionSummary'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'

type Props = {
  title: string

  /** Счётчик записей или правок в заголовке раздела. */
  badge?: string
  defaultExpanded?: boolean
  children: ReactNode
}

const Section = ({ title, badge, defaultExpanded, children }: Props) => (
  <Accordion defaultExpanded={defaultExpanded}>
    <AccordionSummary>
      <div className='flex items-center gap-2'>
        <Typography>{title}</Typography>
        {badge && <Chip variant='tonal' size='small' color='secondary' label={badge} />}
      </div>
    </AccordionSummary>
    <Divider />
    <AccordionDetails className='pbs-6!'>{children}</AccordionDetails>
  </Accordion>
)

export default Section
