'use client'

// React Imports
import { useState } from 'react'

// MUI Imports
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import Typography from '@mui/material/Typography'

// Type Imports
import type { ExtractionResult, MediaAsset } from '@/types/apps/tzkTypes'

// Component Imports
import DialogCloseButton from '@components/dialogs/DialogCloseButton'
import AssetImage from '../../../shared/AssetImage'
import { formatBytes, mediaKindLabels, semanticTypeLabels } from '../../../shared/labels'
import { sourceLabel } from './helpers'

type Props = {
  extraction: ExtractionResult
  asset?: MediaAsset
}

/**
 * Источник записи в том виде, в котором инженер сверяет его с ответом модели. Рукописную
 * страницу паспорта мелким планом не прочесть, поэтому снимок открывается на весь экран
 * и там переключается в натуральную величину: это рабочий инструмент, а не украшение.
 */
const SourcePreview = ({ extraction, asset }: Props) => {
  // States
  const [zoomed, setZoomed] = useState(false)
  const [actualSize, setActualSize] = useState(false)

  const caption = sourceLabel(extraction, asset)
  const isImage = asset?.mime.startsWith('image/') ?? false

  return (
    <div className='flex flex-col gap-3'>
      <Typography variant='h6'>Источник</Typography>
      {isImage && asset ? (
        <>
          <div
            className='flex items-center justify-center bs-[320px] rounded bg-actionHover overflow-hidden cursor-zoom-in'
            onClick={() => setZoomed(true)}
          >
            <AssetImage assetId={asset.id} alt={asset.originalName} className='is-full bs-full object-contain' />
          </div>
          <Button
            variant='tonal'
            color='secondary'
            size='small'
            startIcon={<i className='tabler-zoom-in' />}
            onClick={() => setZoomed(true)}
          >
            Увеличить
          </Button>
          <Dialog open={zoomed} onClose={() => setZoomed(false)} fullWidth maxWidth='xl'>
            <DialogCloseButton onClick={() => setZoomed(false)} disableRipple>
              <i className='tabler-x' />
            </DialogCloseButton>
            <DialogContent className='flex flex-col gap-4 pbs-10'>
              <div className='flex flex-wrap items-center justify-between gap-4'>
                <Typography color='text.primary'>{caption}</Typography>
                <Button
                  variant='tonal'
                  color='secondary'
                  size='small'
                  startIcon={<i className={actualSize ? 'tabler-arrows-minimize' : 'tabler-arrows-maximize'} />}
                  onClick={() => setActualSize(size => !size)}
                >
                  {actualSize ? 'Вписать в окно' : 'Натуральная величина'}
                </Button>
              </div>
              <div className='overflow-auto max-bs-[75vh] bg-actionHover rounded'>
                <AssetImage
                  assetId={asset.id}
                  alt={asset.originalName}
                  raw
                  className={actualSize ? '[max-inline-size:none]' : 'is-full'}
                />
              </div>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <div className='flex items-center gap-3 p-4 rounded bg-actionHover'>
          <i
            className={asset?.mime.startsWith('video/') ? 'tabler-video text-2xl' : 'tabler-file-description text-2xl'}
          />
          <Typography color='text.primary'>{asset ? 'Текстовый документ' : 'Запись без файла-источника'}</Typography>
        </div>
      )}
      <div className='flex flex-col gap-1'>
        <Typography className='font-medium break-words' color='text.primary'>
          {caption}
        </Typography>
        {asset && (
          <Typography variant='body2'>
            {`${mediaKindLabels[asset.kind] ?? asset.kind}${
              asset.semanticType ? `, ${semanticTypeLabels[asset.semanticType] ?? asset.semanticType}` : ''
            }, ${formatBytes(asset.bytes)}`}
          </Typography>
        )}
        {!asset && extraction.subjectKey && (
          <Typography variant='body2'>Текст написан по данным датасета, а не по отдельному файлу.</Typography>
        )}
        {asset && !isImage && (
          <Typography variant='body2'>
            Страницы у текста нет: основанием каждого факта служит дословная цитата из документа — она приведена рядом
            со значением.
          </Typography>
        )}
      </div>
    </div>
  )
}

export default SourcePreview
