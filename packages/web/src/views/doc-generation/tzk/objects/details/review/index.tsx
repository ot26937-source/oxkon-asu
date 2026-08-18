'use client'

// React Imports
import { useCallback, useEffect, useMemo, useState } from 'react'

// Next Imports
import { useRouter } from 'next/navigation'

// MUI Imports
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Grid from '@mui/material/Grid'
import Typography from '@mui/material/Typography'

// Third-party Imports
import { toast } from 'react-toastify'

// Type Imports
import type { ExtractionResult, MediaAsset, ReviewAction, ReviewStatus } from '@/types/apps/tzkTypes'

// Component Imports
import ReviewDetails from './ReviewDetails'
import ReviewQueue from './ReviewQueue'
import { isAcceptBlocked, reviewCategory } from './helpers'
import type { ReviewCategory, ReviewRow } from './helpers'
import { tzkJson } from '../../../shared/api'

export type ReviewTabProps = {
  buildingId: string

  /** Все извлечения объекта; payload — ответ модели, reviewedPayload — правка инженера. */
  extractions: ExtractionResult[]

  /** Файлы объекта: по assetId извлечения находится источник цитаты. */
  assets: MediaAsset[]
}

const actionMessages: Record<ReviewAction, string> = {
  accept: 'Запись принята',
  edit: 'Правка сохранена',
  reject: 'Запись отклонена'
}

/**
 * Проверка извлечений: очередь слева, сравнение источника с ответом модели справа.
 * Записей на объект — десятки, поэтому решение принимается с клавиатуры и очередь сама
 * переходит к следующей записи.
 */
const ReviewTab = ({ extractions, assets }: ReviewTabProps) => {
  // States
  const [items, setItems] = useState(extractions)
  const [status, setStatus] = useState<ReviewStatus | 'all'>('pending_review')
  const [category, setCategory] = useState<ReviewCategory | 'all'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  // Hooks
  const router = useRouter()

  const rows = useMemo<ReviewRow[]>(() => {
    const assetById = new Map(assets.map(asset => [asset.id, asset]))

    return items.map(extraction => {
      const asset = extraction.assetId ? assetById.get(extraction.assetId) : undefined

      return { extraction, asset, category: reviewCategory(extraction, asset) }
    })
  }, [items, assets])

  const visible = useMemo(
    () =>
      rows.filter(
        row =>
          (status === 'all' || row.extraction.reviewStatus === status) &&
          (category === 'all' || row.category === category)
      ),
    [rows, status, category]
  )

  const pending = rows.filter(row => row.extraction.reviewStatus === 'pending_review').length

  // Решение уводит очередь дальше, поэтому выбранной записи может уже не быть в выборке:
  // тогда показывается первая из оставшихся.
  const selected = rows.find(row => row.extraction.id === selectedId) ?? visible[0] ?? null
  const index = selected ? visible.findIndex(row => row.extraction.id === selected.extraction.id) : -1

  const select = useCallback((id: string) => {
    setSelectedId(id)
    setEditing(false)
    setComment('')
  }, [])

  const move = useCallback(
    (step: number) => {
      const next = visible[index + step]

      if (next) {
        select(next.extraction.id)
      }
    },
    [visible, index, select]
  )

  const submit = useCallback(
    async (action: ReviewAction, patch?: Record<string, unknown>) => {
      if (!selected) {
        return
      }

      // Следующая запись считается до изменения списка: принятая уходит из выборки «на проверке».
      const next = visible[index + 1] ?? null

      setBusy(true)

      const { ok, data } = await tzkJson<ExtractionResult>(`/extractions/${selected.extraction.id}/review`, 'POST', {
        action,
        ...(patch ? { patch } : {}),
        ...(comment.trim() ? { comment: comment.trim() } : {})
      })

      setBusy(false)

      if (!ok || !data) {
        return
      }

      toast.success(actionMessages[action])
      setItems(current => current.map(item => (item.id === data.id ? data : item)))
      setComment('')
      setEditing(false)
      setSelectedId(next ? next.extraction.id : null)

      // Счётчик «на проверке» на карточке объекта считается на сервере.
      router.refresh()
    },
    [selected, visible, index, comment, router]
  )

  // Десятки записей на объект: решение и переход должны быть в один клавиатурный ход.
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null

      if (busy || editing || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }

      // Ввод текста и открытый диалог (просмотр снимка) горячие клавиши не перехватывают.
      if (
        target &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
          target.closest('.MuiModal-root'))
      ) {
        return
      }

      if (event.code === 'KeyA' && selected && !isAcceptBlocked(selected.extraction)) {
        event.preventDefault()
        submit('accept')
      } else if (event.code === 'KeyR' && selected) {
        event.preventDefault()
        submit('reject')
      } else if (event.code === 'KeyE' && selected) {
        event.preventDefault()
        setEditing(true)
      } else if (event.code === 'ArrowDown') {
        event.preventDefault()
        move(1)
      } else if (event.code === 'ArrowUp') {
        event.preventDefault()
        move(-1)
      }
    }

    window.addEventListener('keydown', handleKey)

    return () => window.removeEventListener('keydown', handleKey)
  }, [busy, editing, selected, submit, move])

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12, lg: 4 }}>
        <ReviewQueue
          rows={visible}
          selectedId={selected?.extraction.id ?? null}
          pending={pending}
          status={status}
          category={category}
          onStatusChange={value => {
            setStatus(value)
            setSelectedId(null)
            setEditing(false)
          }}
          onCategoryChange={value => {
            setCategory(value)
            setSelectedId(null)
            setEditing(false)
          }}
          onSelect={select}
        />
      </Grid>
      <Grid size={{ xs: 12, lg: 8 }}>
        {selected ? (
          <ReviewDetails
            row={selected}
            blocked={isAcceptBlocked(selected.extraction)}
            busy={busy}
            editing={editing}
            comment={comment}
            position={index >= 0 ? `запись ${index + 1} из ${visible.length}` : 'записи нет в текущей выборке'}
            onComment={setComment}
            onAccept={() => submit('accept')}
            onReject={() => submit('reject')}
            onEditStart={() => setEditing(true)}
            onEditCancel={() => setEditing(false)}
            onEditSave={patch => submit('edit', patch)}
            onPrev={() => move(-1)}
            onNext={() => move(1)}
          />
        ) : (
          <Card>
            <CardContent>
              <Typography>
                {rows.length === 0
                  ? 'Извлечений пока нет: загрузите материалы на вкладке «Материалы» и запустите обработку.'
                  : 'Записей с такими условиями нет — проверка по этому фильтру закончена.'}
              </Typography>
            </CardContent>
          </Card>
        )}
      </Grid>
    </Grid>
  )
}

export default ReviewTab
