'use client'

// Third-party Imports
import { toast } from 'react-toastify'

/** Ошибка Nest приходит как { message: string | string[] }; 422 датасета — как отчёт с missing/errors. */
function errorMessage(data: unknown, status: number): string {
  const body = data as { message?: unknown; missing?: unknown; errors?: unknown } | null

  if (body && Array.isArray(body.message)) return body.message.join(', ')
  if (body && typeof body.message === 'string') return body.message

  if (body && Array.isArray(body.missing) && body.missing.length > 0) {
    return `Не заполнено: ${body.missing.join(', ')}`
  }

  if (body && Array.isArray(body.errors) && body.errors.length > 0) {
    return body.errors.join(', ')
  }

  return `Запрос не выполнен (${status})`
}

export type TzkResponse<T> = { ok: boolean; status: number; data: T | null }

/**
 * Обращение к нашим route handlers: сетевой сбой и ответ с ошибкой не бросают,
 * а показывают тост. Тело ответа возвращается всегда — по нему разбирают 422.
 */
export async function tzkFetch<T>(path: string, init?: RequestInit): Promise<TzkResponse<T>> {
  try {
    const res = await fetch(`/api/tzk${path}`, { cache: 'no-store', ...init })
    const data = (await res.json().catch(() => null)) as T | null

    if (!res.ok) {
      toast.error(errorMessage(data, res.status))
    }

    return { ok: res.ok, status: res.status, data }
  } catch {
    toast.error('Сервер недоступен')

    return { ok: false, status: 0, data: null }
  }
}

export async function tzkJson<T>(path: string, method: 'POST' | 'PATCH', body?: unknown): Promise<TzkResponse<T>> {
  return tzkFetch<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {})
  })
}

export async function tzkUploadForm<T>(path: string, form: FormData): Promise<TzkResponse<T>> {
  return tzkFetch<T>(path, { method: 'POST', body: form })
}
