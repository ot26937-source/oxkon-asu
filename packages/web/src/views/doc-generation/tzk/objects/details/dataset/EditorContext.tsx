'use client'

// React Imports
import { createContext, useContext } from 'react'

// Type Imports
import type { Provenance } from '@/types/apps/tzkTypes'

export type EditorState = {
  data: Record<string, unknown>
  provenance: Provenance

  /** Накопленные правки: путь → новое значение; null — удалить значение. */
  edits: Record<string, unknown>
  setEdit: (path: string, value: unknown) => void
  resetEdit: (path: string) => void

  /** Версия только читается: утверждённая или не последняя. */
  readOnly: boolean

  /** Пути незаполненных обязательных полей из последнего отчёта об утверждении. */
  missing: string[]
}

const EditorContext = createContext<EditorState | null>(null)

export const useEditor = (): EditorState => {
  const state = useContext(EditorContext)

  if (!state) {
    throw new Error('Поля датасета рисуются только внутри EditorContext.Provider')
  }

  return state
}

export default EditorContext
