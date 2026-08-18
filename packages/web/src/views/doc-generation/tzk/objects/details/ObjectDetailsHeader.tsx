'use client'

// Next Imports
import Link from 'next/link'
import { useParams } from 'next/navigation'

// MUI Imports
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

// Type Imports
import type { Locale } from '@configs/i18n'
import type { Building } from '@/types/apps/tzkTypes'

// Component Imports
import { formatAddress } from '../../shared/labels'

// Util Imports
import { getLocalizedUrl } from '@/utils/i18n'

const ObjectDetailsHeader = ({ building }: { building: Building }) => {
  // Hooks
  const { lang: locale } = useParams()

  return (
    <div className='flex flex-wrap justify-between max-sm:flex-col sm:items-center gap-x-6 gap-y-4'>
      <div className='flex flex-col items-start gap-1'>
        <Typography variant='h4'>{formatAddress(building.address)}</Typography>
        <Typography>{`Кадастровый номер ${building.cadastralNumber}`}</Typography>
      </div>
      <Button
        variant='tonal'
        color='secondary'
        component={Link}
        href={getLocalizedUrl('/doc-generation/tzk', locale as Locale)}
        startIcon={<i className='tabler-arrow-left' />}
      >
        К списку объектов
      </Button>
    </div>
  )
}

export default ObjectDetailsHeader
