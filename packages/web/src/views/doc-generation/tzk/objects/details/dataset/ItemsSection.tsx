'use client'

// MUI Imports
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'

// Type Imports
import type { ItemsSpec } from './fields'

// Component Imports
import AssetImage from '../../../shared/AssetImage'
import FieldGrid from './FieldGrid'
import Section from './Section'
import { getAtPath } from './paths'
import { useEditor } from './EditorContext'

type Photo = { id: number; asset_id?: string; caption?: string }

/** Эталонный набор doc-render адресует картинки путями, наши материалы — uuid файла. */
const isAssetId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value)

const Thumbnail = ({ assetId, alt }: { assetId: unknown; alt: string }) =>
  isAssetId(assetId) ? (
    <AssetImage assetId={assetId} alt={alt} className='bs-[100px] is-[100px] object-cover rounded' />
  ) : (
    <Chip variant='tonal' size='small' color='secondary' label={`файл: ${String(assetId ?? 'не задан')}`} />
  )

/** Фотографии записи: photo_ids ссылаются на сквозную нумерацию раздела «Фотоматериалы». */
const PhotoRefs = ({ ids, photos }: { ids: number[]; photos: Photo[] }) => (
  <div className='flex flex-wrap gap-4'>
    {ids.map(id => {
      const photo = photos.find(item => item.id === id)

      return (
        <div key={id} className='flex flex-col gap-1 is-[120px]'>
          <Thumbnail assetId={photo?.asset_id} alt={photo?.caption ?? `Фото № ${id}`} />
          <Typography variant='body2'>{`№ ${id}`}</Typography>
        </div>
      )
    })}
  </div>
)

const ItemsSection = ({ spec }: { spec: ItemsSpec }) => {
  // Hooks
  const { data } = useEditor()

  // Vars
  const items = (getAtPath(data, spec.basePath) as Record<string, unknown>[] | undefined) ?? []
  const photos = (getAtPath(data, 'photos') as Photo[] | undefined) ?? []

  return (
    <Section title={spec.title} badge={`${items.length}`}>
      {items.length === 0 ? (
        <Typography>Записей нет: они появятся после пересборки датасета из принятых извлечений.</Typography>
      ) : (
        <div className='flex flex-col gap-6'>
          {items.map((item, index) => {
            const prefix = `${spec.basePath}[${index}]`
            const photoIds = (item.photo_ids as number[] | undefined) ?? []

            return (
              <div key={prefix} className='flex flex-col gap-4 border rounded plb-5 pli-5'>
                <div className='flex items-center gap-3'>
                  <Chip variant='tonal' size='small' color='primary' label={index + 1} />
                  <Typography variant='h6'>{String(item[spec.titlePath] ?? 'Без названия')}</Typography>
                </div>
                {spec.thumbnail && <Thumbnail assetId={item.asset_id} alt={String(item.caption ?? '')} />}
                <FieldGrid fields={spec.fields} prefix={prefix} />
                {spec.nested?.map(nested => {
                  const rows = (getAtPath(item, nested.path) as unknown[] | undefined) ?? []

                  return (
                    <div key={nested.path} className='flex flex-col gap-4'>
                      <Divider textAlign='left'>
                        <Typography variant='body2'>{`${nested.title}: ${rows.length}`}</Typography>
                      </Divider>
                      {rows.map((row, rowIndex) => (
                        <FieldGrid
                          key={`${prefix}.${nested.path}[${rowIndex}]`}
                          fields={nested.fields}
                          prefix={`${prefix}.${nested.path}[${rowIndex}]`}
                        />
                      ))}
                    </div>
                  )
                })}
                {spec.photos && photoIds.length > 0 && (
                  <>
                    <Divider textAlign='left'>
                      <Typography variant='body2'>Фотографии</Typography>
                    </Divider>
                    <PhotoRefs ids={photoIds} photos={photos} />
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Section>
  )
}

export default ItemsSection
