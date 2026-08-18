// MUI Imports
import Alert from '@mui/material/Alert'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'

// Component Imports
import StatusChip from '../../../shared/StatusChip'
import {
  defectCauseLabels,
  elementKeyLabels,
  imageQualityLabels,
  passportFieldLabels,
  semanticTypeLabels,
  severityHintMeta
} from '../../../shared/labels'
import { formatConfidence, formatValue, passportFields } from './helpers'
import type { ClassificationPayload, DefectPayload, ReviewCategory, SectionDraftPayload } from './helpers'

type Props = {
  category: ReviewCategory
  payload: Record<string, unknown>
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className='flex flex-col gap-1'>
    <Typography variant='body2'>{label}</Typography>
    {children}
  </div>
)

/** Дословное основание значения: то, что инженер сверяет с оригиналом. */
const Quote = ({ quote, page }: { quote: string | null; page?: number | null }) =>
  quote ? (
    <div className='flex flex-col gap-1 border-is pis-3'>
      <Typography variant='body2' className='italic' color='text.primary'>
        {`«${quote}»`}
      </Typography>
      {page != null && <Typography variant='body2'>{`страница ${page}`}</Typography>}
    </div>
  ) : (
    <Typography variant='body2' color='warning.main'>
      Цитата-основание не приведена
    </Typography>
  )

const Classification = ({ payload }: { payload: ClassificationPayload }) => (
  <div className='flex flex-col gap-4'>
    <Field label='Тип изображения'>
      <Typography className='font-medium' color='text.primary'>
        {semanticTypeLabels[payload.type as keyof typeof semanticTypeLabels] ?? payload.type}
      </Typography>
    </Field>
    <Field label='Конструкция'>
      <Typography color='text.primary'>
        {payload.element_key ? (elementKeyLabels[payload.element_key] ?? payload.element_key) : 'не определена'}
      </Typography>
    </Field>
    <Field label='Качество снимка'>
      <Typography color='text.primary'>{imageQualityLabels[payload.quality] ?? payload.quality}</Typography>
    </Field>
    <Field label='Обоснование модели'>
      <Typography color='text.primary'>{payload.reason}</Typography>
    </Field>
  </div>
)

const Defects = ({ payload }: { payload: DefectPayload }) => (
  <div className='flex flex-col gap-4'>
    <Field label='Конструкция'>
      <Typography className='font-medium' color='text.primary'>
        {payload.element_key ? (elementKeyLabels[payload.element_key] ?? payload.element_key) : 'не определена'}
      </Typography>
    </Field>
    <Field label='Подпись к фотолисту'>
      <Typography color='text.primary'>{payload.caption}</Typography>
    </Field>
    {payload.not_visible && <Alert severity='info'>Модель не различила дефекты на снимке.</Alert>}
    {(payload.defects ?? []).map((defect, index) => (
      <div key={index} className='flex flex-col gap-2 p-4 rounded bg-actionHover'>
        <Typography color='text.primary'>{defect.text}</Typography>
        <div className='flex flex-wrap items-center gap-2'>
          {severityHintMeta[defect.severity_hint] && <StatusChip meta={severityHintMeta[defect.severity_hint]} />}
          <Typography variant='body2'>{`уверенность ${formatConfidence(defect.confidence)}`}</Typography>
        </div>
        {defect.cause_hypothesis && (
          <Typography variant='body2'>
            {`Причина: ${defectCauseLabels[defect.cause_hypothesis] ?? defect.cause_hypothesis}`}
          </Typography>
        )}
      </div>
    ))}
  </div>
)

const PassportFields = ({ payload }: { payload: Record<string, unknown> }) => {
  const fields = passportFields(payload)

  return (
    <div className='flex flex-col gap-4'>
      {payload.not_a_passport === true && (
        <Alert severity='warning'>Модель считает, что это не страница паспорта.</Alert>
      )}
      {payload.address_mismatch === true && (
        <Alert severity='warning'>Адрес на странице расходится с адресом, прочитанным на других страницах.</Alert>
      )}
      {fields.length === 0 && <Typography>Модель не прочитала ни одного поля.</Typography>}
      {fields.map(([path, field], index) => (
        <div key={path} className='flex flex-col gap-2'>
          {index > 0 && <Divider />}
          <div className='flex flex-wrap items-baseline justify-between gap-x-4'>
            <Typography variant='body2'>{passportFieldLabels[path] ?? path}</Typography>
            <Typography variant='body2' className='font-mono'>
              {path}
            </Typography>
          </div>
          <Typography className='font-medium' color='text.primary'>
            {formatValue(field.value)}
          </Typography>
          <Quote quote={field.quote} page={field.page} />
          <Typography variant='body2'>{`уверенность ${formatConfidence(field.confidence)}`}</Typography>
        </div>
      ))}
    </div>
  )
}

const SectionDraft = ({ payload }: { payload: SectionDraftPayload }) => (
  <div className='flex flex-col gap-4'>
    {payload.text ? (
      <Typography color='text.primary'>{payload.text}</Typography>
    ) : (
      <Alert severity='warning'>Текст раздела не записан.</Alert>
    )}
  </div>
)

/** Ответ модели в том виде, в каком его читает инженер: без JSON и без английских ключей. */
const PayloadView = ({ category, payload }: Props) => {
  if (category === 'media_classification') {
    return <Classification payload={payload as unknown as ClassificationPayload} />
  }

  if (category === 'defect_extraction') {
    return <Defects payload={payload as unknown as DefectPayload} />
  }

  if (category === 'section_draft') {
    return <SectionDraft payload={payload as unknown as SectionDraftPayload} />
  }

  return <PassportFields payload={payload} />
}

export default PayloadView
