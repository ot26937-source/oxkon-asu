'use client'

// React Imports
import { useRef, useState } from 'react'

// MUI Imports
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import Typography from '@mui/material/Typography'
import { styled } from '@mui/material/styles'
import type { BoxProps } from '@mui/material/Box'

// Third-party Imports
import { useDropzone } from 'react-dropzone'
import { toast } from 'react-toastify'

// Type Imports
import type { ImportResult, UploadResult } from '@/types/apps/tzkTypes'

// Component Imports
import CustomAvatar from '@core/components/mui/Avatar'
import { tzkUploadForm } from '../../../shared/api'
import { formatBytes } from '../../../shared/labels'

// Styled Component Imports
import AppReactDropzone from '@/libs/styles/AppReactDropzone'

const Dropzone = styled(AppReactDropzone)<BoxProps>(({ theme }) => ({
  '& .dropzone': {
    minHeight: 'unset',
    padding: theme.spacing(8),
    [theme.breakpoints.down('sm')]: {
      paddingInline: theme.spacing(5)
    },
    '&+.MuiList-root .MuiListItem-root .file-name': {
      fontWeight: theme.typography.body1.fontWeight
    }
  }
}))

/** react-dropzone кладёт относительный путь в path, выбор папки — в webkitRelativePath. */
type FileWithPath = File & { path?: string }

const relativePath = (file: File): string => {
  const raw = (file as FileWithPath).path || file.webkitRelativePath || file.name

  return raw.replace(/^\.?\//, '')
}

const MaterialsUpload = ({ buildingId, onUploaded }: { buildingId: string; onUploaded: () => void }) => {
  // States
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)

  // Hooks
  const folderInput = useRef<HTMLInputElement>(null)

  const { getRootProps, getInputProps } = useDropzone({
    onDrop: (accepted: File[]) => setFiles(previous => [...previous, ...accepted])
  })

  const handleRemove = (file: File) => setFiles(previous => previous.filter(item => item !== file))

  const handleUpload = async () => {
    setUploading(true)

    // Одиночный файл без папки грузится штучным эндпоинтом, всё остальное — импортом папки.
    const single = files.length === 1 && !relativePath(files[0]).includes('/')

    if (single) {
      const form = new FormData()

      form.append('file', files[0])

      const { ok, data } = await tzkUploadForm<UploadResult>(`/objects/${buildingId}/assets`, form)

      if (ok) {
        toast.success(data?.deduplicated ? 'Файл уже был загружен' : 'Файл загружен')
        setFiles([])
        onUploaded()
      }
    } else {
      const form = new FormData()

      files.forEach(file => form.append('files', file))
      files.forEach(file => form.append('paths', relativePath(file)))

      const { ok, data } = await tzkUploadForm<ImportResult>(`/objects/${buildingId}/assets/import`, form)

      if (ok) {
        const added = data?.assets.filter(asset => !asset.deduplicated).length ?? 0

        toast.success(`Загружено файлов: ${added} из ${files.length}`)
        setFiles([])
        onUploaded()
      }
    }

    setUploading(false)
  }

  return (
    <Dropzone>
      <Card>
        <CardHeader
          title='Загрузка материалов'
          subheader='Фотографии, видео, сканы паспорта и документы объекта'
          action={
            <Button
              variant='tonal'
              color='secondary'
              size='small'
              startIcon={<i className='tabler-folder' />}
              onClick={() => folderInput.current?.click()}
            >
              Выбрать папку
            </Button>
          }
          sx={{ '& .MuiCardHeader-action': { alignSelf: 'center' } }}
        />
        <CardContent>
          <div {...getRootProps({ className: 'dropzone' })}>
            <input {...getInputProps()} />
            <div className='flex items-center flex-col gap-2 text-center'>
              <CustomAvatar variant='rounded' skin='light' color='secondary'>
                <i className='tabler-upload' />
              </CustomAvatar>
              <Typography variant='h5'>Перетащите файлы или папку сюда</Typography>
              <Typography color='text.disabled'>или</Typography>
              <Button variant='tonal' size='small'>
                Выбрать файлы
              </Button>
            </div>
          </div>
          <input
            ref={folderInput}
            type='file'
            multiple
            hidden

            // Выбор каталога поддерживается только нестандартным атрибутом.
            {...{ webkitdirectory: '' }}
            onChange={event => setFiles(previous => [...previous, ...Array.from(event.target.files ?? [])])}
          />
          {files.length > 0 && (
            <>
              <List>
                {files.map(file => (
                  <ListItem key={relativePath(file)} className='pis-4 plb-3'>
                    <div className='file-details'>
                      <div className='file-preview'>
                        <i className='tabler-file-description' />
                      </div>
                      <div>
                        <Typography className='file-name font-medium' color='text.primary'>
                          {relativePath(file)}
                        </Typography>
                        <Typography className='file-size' variant='body2'>
                          {formatBytes(file.size)}
                        </Typography>
                      </div>
                    </div>
                    <IconButton onClick={() => handleRemove(file)}>
                      <i className='tabler-x text-xl' />
                    </IconButton>
                  </ListItem>
                ))}
              </List>
              <div className='buttons'>
                <Button color='secondary' variant='tonal' disabled={uploading} onClick={() => setFiles([])}>
                  Очистить
                </Button>
                <Button
                  variant='contained'
                  disabled={uploading}
                  startIcon={uploading ? <i className='tabler-loader animate-spin' /> : null}
                  onClick={handleUpload}
                >
                  {uploading ? 'Загрузка…' : `Загрузить (${files.length})`}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </Dropzone>
  )
}

export default MaterialsUpload
