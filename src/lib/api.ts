// Small typed client for the local server. Errors from the new API arrive as
// { error: { code, message } }; the older chat routes use { error: "text" }.

import type { ApiErrorCode } from '../../shared/api'

export class ApiRequestError extends Error {
  readonly status: number
  readonly code: ApiErrorCode | 'network'
  constructor(status: number, code: ApiErrorCode | 'network', message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export async function api<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiRequestError(0, 'network', 'The hackmate server is not running. Start it with npm run dev (or npm run dev:mock).')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = data?.error
    if (err && typeof err === 'object') throw new ApiRequestError(res.status, err.code ?? 'internal', err.message ?? 'Request failed.')
    throw new ApiRequestError(res.status, 'internal', typeof err === 'string' ? err : `Request failed (${res.status}).`)
  }
  return data as T
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')
