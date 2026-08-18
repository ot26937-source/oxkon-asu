'use client'

// MUI Imports
import Chip from '@mui/material/Chip'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'

// Type Imports
import type { FieldKind, FieldSpec } from './fields'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import ProvenanceInfo from '../../../shared/ProvenanceInfo'
import { isHumanOnly, optionLabel } from './fields'
import { getAtPath, resolveProvenance } from './paths'
import { useEditor } from './EditorContext'

/** Значение датасета в строке ввода; множественный выбор всегда получает массив. */
const toInput = (value: unknown, kind: FieldKind): string | string[] => {
  if (kind === 'multiselect') return Array.isArray(value) ? value.map(String) : []
  if (value === undefined || value === null) return ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'

  return String(value)
}

const FieldRow = ({ spec, path }: { spec: FieldSpec; path: string }) => {
  // Hooks
  const { data, provenance, edits, setEdit, resetEdit, readOnly, missing } = useEditor()

  // Vars
  const stored = getAtPath(data, path)
  const edited = path in edits
  const value = edited ? edits[path] : stored
  const source = resolveProvenance(provenance, path)
  const humanOnly = isHumanOnly(path)
  const isMissing = missing.includes(path)
  const kind = spec.kind ?? 'text'

  /** Пустая строка — не пустое значение, а удаление ключа: так работает merge patch. */
  const handleChange = (raw: string | string[]) => {
    if (raw === '' || (Array.isArray(raw) && raw.length === 0)) {
      if (stored === undefined) {
        resetEdit(path)
      } else {
        setEdit(path, null)
      }

      return
    }

    if (kind === 'number') {
      const parsed = Number(raw)

      setEdit(path, Number.isNaN(parsed) ? raw : parsed)

      return
    }

    if (kind === 'boolean') {
      setEdit(path, raw === 'true')

      return
    }

    setEdit(path, raw)
  }

  const select = kind === 'select' || kind === 'multiselect' || kind === 'boolean'

  const options =
    kind === 'boolean'
      ? [
          { value: 'true', label: 'да' },
          { value: 'false', label: 'нет' }
        ]
      : (spec.options ?? [])

  return (
    <div className='flex flex-col gap-1'>
      <CustomTextField
        fullWidth
        select={select}
        label={spec.required ? `${spec.label} *` : spec.label}
        value={toInput(value, kind)}
        disabled={readOnly}
        error={isMissing}
        multiline={kind === 'multiline'}
        minRows={kind === 'multiline' ? 3 : undefined}
        type={kind === 'number' ? 'number' : kind === 'date' ? 'date' : kind === 'month' ? 'month' : 'text'}
        slotProps={{
          inputLabel: kind === 'date' || kind === 'month' ? { shrink: true } : undefined,
          select: {
            multiple: kind === 'multiselect',
            displayEmpty: true,
            renderValue: selected =>
              Array.isArray(selected) ? (
                <div className='flex flex-wrap gap-2'>
                  {selected.map(item => (
                    <Chip key={item} size='small' variant='tonal' label={optionLabel(spec.options, item)} />
                  ))}
                </div>
              ) : (
                optionLabel(options, selected as string) || 'не задано'
              )
          }
        }}
        helperText={
          isMissing
            ? 'Обязательное поле: без него версия не утверждается'
            : humanOnly
              ? 'Категорию и вердикт модель не предлагает принципиально — значение ставит инженер'
              : undefined
        }
        onChange={event => handleChange(event.target.value)}
      >
        {kind !== 'multiselect' && (
          <MenuItem value=''>
            <em>не задано</em>
          </MenuItem>
        )}
        {options.map(option => (
          <MenuItem key={option.value} value={option.value}>
            {option.label}
          </MenuItem>
        ))}
      </CustomTextField>
      <div className='flex flex-wrap items-center gap-2'>
        {edited && <Chip variant='tonal' size='small' color='warning' label='изменено' />}
        {humanOnly && <Chip variant='tonal' size='small' color='secondary' label='ставит только инженер' />}
        {value !== undefined && value !== null && <ProvenanceInfo entry={source?.entry} />}
        {source && source.path !== path && (
          <Typography variant='body2' color='text.disabled'>
            {`происхождение записано на «${source.path}»`}
          </Typography>
        )}
      </div>
    </div>
  )
}

export default FieldRow
