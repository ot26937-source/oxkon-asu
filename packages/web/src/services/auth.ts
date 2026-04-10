import { backendFetchJson } from './backend'

export type BackendLoginResponse = {
  id: string
  name: string
  email: string
  image: string | null
}

export async function loginWithCredentials(email: string, password: string) {
  return backendFetchJson<BackendLoginResponse | unknown>('/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email, password })
  })
}
