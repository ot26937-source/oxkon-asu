export const DEFAULT_BACKEND_URL = 'http://localhost:4000/api/v1'

export function getBackendUrl() {
  return process.env.BACKEND_API_URL ?? DEFAULT_BACKEND_URL
}

export function buildBackendUrl(path: string) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  return `${getBackendUrl()}${normalizedPath}`
}

export async function backendFetch(path: string, init?: RequestInit) {
  return fetch(buildBackendUrl(path), init)
}

export async function backendFetchJson<T>(path: string, init?: RequestInit) {
  const res = await backendFetch(path, init)
  const data = (await res.json().catch(() => null)) as T | null

  return { res, data }
}
