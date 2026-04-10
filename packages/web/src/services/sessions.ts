import { backendFetchJson } from './backend'

export async function ensureSession(params: { email: string; deviceName: string | null; deviceId: string; userAgent: string }) {
  const { email, deviceName, deviceId, userAgent } = params

  return backendFetchJson<{ id: string } | unknown>('/sessions/ensure', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-agent': userAgent },
    body: JSON.stringify({ email, deviceName, deviceId })
  })
}

export async function listSessions(sessionId?: string) {
  return backendFetchJson<unknown>('/sessions', {
    headers: sessionId ? { 'x-session-id': sessionId } : undefined,
    cache: 'no-store'
  })
}

export async function deleteSession(params: { id: string; sessionId?: string }) {
  const { id, sessionId } = params

  return backendFetchJson<unknown>(`/sessions/${id}`, {
    method: 'DELETE',
    headers: sessionId ? { 'x-session-id': sessionId } : undefined
  })
}

export async function revokeOtherSessions(sessionId: string) {
  return backendFetchJson<unknown>('/sessions/revoke-others', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(sessionId ? { 'x-session-id': sessionId } : {}) },
    body: JSON.stringify({ exceptSessionId: sessionId })
  })
}
