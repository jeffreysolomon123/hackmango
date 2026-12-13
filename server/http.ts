// HTTP plumbing for the new API: one error shape (spec §7), localhost-only
// guards, and the error middleware.

import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import type { ApiError, ApiErrorCode } from '../shared/api.ts'
import { PathError } from './project/paths.ts'

export class HttpError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly details?: unknown

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function sendError(res: Response, status: number, code: ApiErrorCode, message: string, details?: unknown) {
  const body: ApiError = { error: { code, message, ...(details === undefined ? {} : { details }) } }
  res.status(status).json(body)
}

export function errorMiddleware(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err)
  if (err instanceof HttpError) return sendError(res, err.status, err.code, err.message, err.details)
  if (err instanceof ZodError)
    return sendError(res, 400, 'validation', err.issues[0]?.message ?? 'Invalid request.', err.issues)
  if (err instanceof PathError) return sendError(res, 403, 'forbidden', err.message)
  if (err instanceof SyntaxError && 'body' in err) return sendError(res, 400, 'bad_request', 'Request body is not valid JSON.')
  console.error(err)
  sendError(res, 500, 'internal', 'Something went wrong on the HackMango server.')
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * CORS allows only the UI origin, and any request carrying another Origin is refused
 * outright (a simple cross-site POST would otherwise skip the preflight). The Host
 * check blocks DNS-rebinding pages that resolve their own domain to 127.0.0.1.
 */
export function localOnly(allowedOrigins: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '')
    if (!LOCAL_HOSTS.has(host)) return sendError(res, 403, 'forbidden', 'HackMango only accepts local requests.')

    const origin = req.headers.origin
    if (origin) {
      if (!allowedOrigins.includes(origin)) return sendError(res, 403, 'forbidden', `Origin not allowed: ${origin}`)
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Last-Event-ID')
        return res.status(204).end()
      }
    }
    next()
  }
}
