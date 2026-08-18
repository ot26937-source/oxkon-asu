'use client'

// React Imports
import { useState } from 'react'

// MUI Imports
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import {
  defectCauseLabels,
  elementKeyLabels,
  imageQualityLabels,
  passportFieldLabels,
  semanticTypeLabels,
  severityHintMeta
} from '../../../shared/labels'
import { formatConfidence, isPassportField, passportFields } from './helpers'
import type { DefectPayload, PassportField, ReviewCategory } from './helpers'

type Props = {
  category: ReviewCategory

  /** Данные, поверх которых считается патч: правка инженера, если она уже была. */
  payload: Record<string, unknown>
  busy: boolean
  onCancel: () => void
  onSave: (patch: Record<string, unknown>) => void
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Меняется только то, что инженер тронул: остальные ключи в патч не попадают. */
function changedKeys(source: Record<string, unknown>, draft: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(draft).filter(([key, value]) => !same(value, source[key])))
}

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => (
    <MenuItem key={value} value={value}>
      {label}
    </MenuItem>
  ))

/** Величина строки паспорта: тип поля виден по прочитанному значению, ввод под него и подстраивается. */
const ValueInput = ({
  label,
  value,
  onChange
}: {
  label: string
  value: PassportField['value']
  onChange: (value: PassportField['value']) => void
}) => {
  if (typeof value === 'boolean') {
    return (
      <CustomTextField
        select
        fullWidth
        label={label}
        value={value ? 'yes' : 'no'}
        onChange={e => onChange(e.target.value === 'yes')}
      >
        <MenuItem value='yes'>Да</MenuItem>
        <MenuItem value='no'>Нет</MenuItem>
      </CustomTextField>
    )
  }

  if (typeof value === 'number') {
    return (
      <CustomTextField
        fullWidth
        label={label}
        type='number'
        value={value}
        onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    )
  }

  if (value !== null && typeof value === 'object') {
    return (
      <div className='flex flex-wrap gap-4'>
        {Object.entries(value).map(([key, item]) => (
          <CustomTextField
            key={key}
            label={`${label}, ${key}`}
            type='number'
            value={item}
            onChange={e => onChange({ ...value, [key]: Number(e.target.value) })}
          />
        ))}
      </div>
    )
  }

  const text = value ?? ''

  return (
    <CustomTextField
      fullWidth
      label={label}
      multiline={text.length > 40}
      value={text}
      onChange={e => onChange(e.target.value)}
    />
  )
}

const PayloadEditor = ({ category, payload, busy, onCancel, onSave }: Props) => {
  // States
  const [draft, setDraft] = useState<Record<string, unknown>>(payload)
  const [removed, setRemoved] = useState<string[]>([])

  const isPassport = category === 'passport_extraction' || category === 'text_facts'

  const patch = isPassport
    ? {
        ...Object.fromEntries(removed.map(path => [path, null])),
        ...Object.fromEntries(
          passportFields(draft)
            .filter(([path, field]) => {
              const source = payload[path]

              return !removed.includes(path) && isPassportField(source) && !same(source.value, field.value)
            })
            .map(([path, field]) => [path, { value: field.value }])
        )
      }
    : changedKeys(payload, draft)

  const setValue = (key: string, value: unknown) => setDraft(current => ({ ...current, [key]: value }))

  const setFieldValue = (path: string, value: PassportField['value']) =>
    setDraft(current => ({ ...current, [path]: { ...(current[path] as PassportField), value } }))

  const defects = (draft.defects as DefectPayload['defects']) ?? []

  const setDefect = (index: number, patchItem: Partial<DefectPayload['defects'][number]>) =>
    setValue(
      'defects',
      defects.map((defect, position) => (position === index ? { ...defect, ...patchItem } : defect))
    )

  return (
    <div className='flex flex-col gap-4'>
      <Alert severity='info' icon={<i className='tabler-info-circle' />}>
        Исходный ответ модели не меняется: правка сохраняется отдельно и в датасет идёт именно она.
      </Alert>

      {category === 'media_classification' && (
        <>
          <CustomTextField
            select
            fullWidth
            label='Тип изображения'
            value={(draft.type as string) ?? ''}
            onChange={e => setValue('type', e.target.value)}
          >
            {options(semanticTypeLabels)}
          </CustomTextField>
          <CustomTextField
            select
            fullWidth
            label='Конструкция'
            value={(draft.element_key as string | null) ?? ''}
            onChange={e => setValue('element_key', e.target.value === '' ? null : e.target.value)}
          >
            <MenuItem value=''>не определена</MenuItem>
            {options(elementKeyLabels)}
          </CustomTextField>
          <CustomTextField
            select
            fullWidth
            label='Качество снимка'
            value={(draft.quality as string) ?? ''}
            onChange={e => setValue('quality', e.target.value)}
          >
            {options(imageQualityLabels)}
          </CustomTextField>
          <CustomTextField
            fullWidth
            multiline
            minRows={2}
            label='Обоснование'
            value={(draft.reason as string) ?? ''}
            onChange={e => setValue('reason', e.target.value)}
          />
        </>
      )}

      {category === 'defect_extraction' && (
        <>
          <CustomTextField
            select
            fullWidth
            label='Конструкция'
            value={(draft.element_key as string | null) ?? ''}
            onChange={e => setValue('element_key', e.target.value === '' ? null : e.target.value)}
          >
            <MenuItem value=''>не определена</MenuItem>
            {options(elementKeyLabels)}
          </CustomTextField>
          <CustomTextField
            fullWidth
            label='Подпись к фотолисту'
            value={(draft.caption as string) ?? ''}
            onChange={e => setValue('caption', e.target.value)}
          />
          <FormControlLabel
            control={
              <Switch checked={Boolean(draft.not_visible)} onChange={e => setValue('not_visible', e.target.checked)} />
            }
            label='Дефекты на снимке не различимы'
          />
          {defects.map((defect, index) => (
            <div key={index} className='flex flex-col gap-4 p-4 rounded bg-actionHover'>
              <div className='flex items-start gap-2'>
                <CustomTextField
                  fullWidth
                  multiline
                  minRows={2}
                  label={`Дефект ${index + 1}`}
                  value={defect.text}
                  onChange={e => setDefect(index, { text: e.target.value })}
                />
                <Tooltip title='Убрать дефект'>
                  <IconButton
                    onClick={() =>
                      setValue(
                        'defects',
                        defects.filter((_, position) => position !== index)
                      )
                    }
                  >
                    <i className='tabler-trash' />
                  </IconButton>
                </Tooltip>
              </div>
              <div className='flex flex-wrap gap-4'>
                <CustomTextField
                  select
                  className='min-is-[200px] flex-auto'
                  label='Причина'
                  value={defect.cause_hypothesis ?? ''}
                  onChange={e => setDefect(index, { cause_hypothesis: e.target.value === '' ? null : e.target.value })}
                >
                  <MenuItem value=''>не определена</MenuItem>
                  {options(defectCauseLabels)}
                </CustomTextField>
                <CustomTextField
                  select
                  className='min-is-[200px] flex-auto'
                  label='Выраженность'
                  value={defect.severity_hint}
                  onChange={e => setDefect(index, { severity_hint: e.target.value })}
                >
                  {options(
                    Object.fromEntries(Object.entries(severityHintMeta).map(([key, meta]) => [key, meta.label]))
                  )}
                </CustomTextField>
              </div>
              <Typography variant='body2'>{`Уверенность модели: ${formatConfidence(defect.confidence)}`}</Typography>
            </div>
          ))}
        </>
      )}

      {category === 'section_draft' && (
        <CustomTextField
          fullWidth
          multiline
          minRows={6}
          label='Текст раздела'
          value={(draft.text as string | null) ?? ''}
          onChange={e => setValue('text', e.target.value)}
        />
      )}

      {isPassport &&
        passportFields(draft)
          .filter(([path]) => !removed.includes(path))
          .map(([path, field], index) => (
            <div key={path} className='flex flex-col gap-2'>
              {index > 0 && <Divider />}
              <Typography variant='body2' className='font-mono'>
                {path}
              </Typography>
              <div className='flex items-start gap-2'>
                <div className='flex-auto'>
                  <ValueInput
                    label={passportFieldLabels[path] ?? path}
                    value={field.value}
                    onChange={value => setFieldValue(path, value)}
                  />
                </div>
                <Tooltip title='Убрать поле из записи'>
                  <IconButton onClick={() => setRemoved(current => [...current, path])}>
                    <i className='tabler-trash' />
                  </IconButton>
                </Tooltip>
              </div>
              {field.quote && (
                <Typography variant='body2' className='border-is pis-3 italic'>
                  {`«${field.quote}»${field.page != null ? `, страница ${field.page}` : ''}`}
                </Typography>
              )}
            </div>
          ))}

      {removed.length > 0 && (
        <Alert severity='warning' onClose={() => setRemoved([])}>
          {`Будут убраны поля: ${removed.map(path => passportFieldLabels[path] ?? path).join(', ')}`}
        </Alert>
      )}

      <div className='flex flex-wrap items-center gap-4'>
        <Button
          variant='contained'
          disabled={busy || Object.keys(patch).length === 0}
          startIcon={<i className='tabler-device-floppy' />}
          onClick={() => onSave(patch)}
        >
          Сохранить правку
        </Button>
        <Button variant='tonal' color='secondary' disabled={busy} onClick={onCancel}>
          Отмена
        </Button>
        <Typography variant='body2'>{`Изменено полей: ${Object.keys(patch).length}`}</Typography>
      </div>
    </div>
  )
}

export default PayloadEditor
