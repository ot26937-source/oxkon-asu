'use client'

// MUI Imports
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'

// Component Imports
import DialogCloseButton from '@components/dialogs/DialogCloseButton'
import { arrayBoundary, buildPatch, formatValue, getAtPath } from './paths'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

type Props = {
  open: boolean
  onClose: () => void
  data: Record<string, unknown>
  edits: Record<string, unknown>

  /** Номер версии, которая появится после сохранения. */
  nextVersion: number
  saving: boolean
  onSave: () => void
  onReset: (path: string) => void
}

const PatchPreviewDialog = ({ open, onClose, data, edits, nextVersion, saving, onSave, onReset }: Props) => {
  // Vars
  const paths = Object.keys(edits)
  const arrays = [...new Set(paths.map(arrayBoundary).filter(Boolean))] as string[]

  return (
    <Dialog fullWidth open={open} maxWidth='md' scroll='body' onClose={onClose} closeAfterTransition={false}>
      <DialogCloseButton onClick={onClose} disableRipple>
        <i className='tabler-x' />
      </DialogCloseButton>
      <DialogTitle variant='h4' className='flex flex-col gap-2 text-center sm:pbs-16 sm:pbe-6 sm:pli-16'>
        Правки датасета
        <Typography component='span' className='flex flex-col text-center'>
          {`Сохранение не меняет текущую версию, а создаёт новую — v${nextVersion}.`}
        </Typography>
      </DialogTitle>
      <DialogContent className='flex flex-col gap-4 sm:pli-16'>
        <div className='overflow-x-auto'>
          <table className={tableStyles.table}>
            <thead>
              <tr>
                <th>Путь</th>
                <th>Было</th>
                <th>Станет</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {paths.map(path => (
                <tr key={path}>
                  <td>
                    <Typography color='text.primary' className='font-medium'>
                      {path}
                    </Typography>
                  </td>
                  <td>
                    <Typography>{formatValue(getAtPath(data, path))}</Typography>
                  </td>
                  <td>
                    <Typography color={edits[path] === null ? 'error.main' : 'text.primary'}>
                      {formatValue(edits[path])}
                    </Typography>
                  </td>
                  <td>
                    <IconButton size='small' title='Отменить правку' onClick={() => onReset(path)}>
                      <i className='tabler-x text-textSecondary' />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {arrays.length > 0 && (
          <Alert severity='warning'>
            {`Правка внутри массива уносит его целиком (${arrays.join(', ')}): merge patch не адресует элементы. ` +
              'Весь массив станет ручным — происхождение отдельных значений внутри него будет «Инженер».'}
          </Alert>
        )}
        <Typography variant='body2'>Тело запроса PATCH /objects/:id/dataset:</Typography>
        <pre className='bg-actionHover rounded plb-3 pli-4 overflow-auto max-bs-[240px] text-sm'>
          {JSON.stringify(buildPatch(data, edits), null, 2)}
        </pre>
      </DialogContent>
      <DialogActions className='justify-center pbs-0 sm:pbe-16 sm:pli-16'>
        <Button variant='tonal' color='secondary' disabled={saving} onClick={onClose}>
          Продолжить правку
        </Button>
        <Button
          variant='contained'
          disabled={saving || paths.length === 0}
          startIcon={saving ? <i className='tabler-loader animate-spin' /> : <i className='tabler-device-floppy' />}
          onClick={onSave}
        >
          {saving ? 'Сохранение…' : `Сохранить как v${nextVersion}`}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default PatchPreviewDialog
