// Shapes shared by the HTTP API and its client.

/** Every error from the new API uses this shape (spec §7). */
export type ApiError = { error: { code: ApiErrorCode; message: string; details?: unknown } }

export type ApiErrorCode =
  | 'bad_request'
  | 'validation'
  | 'not_found'
  | 'forbidden'
  | 'no_project'
  | 'conflict'
  | 'not_implemented'
  | 'internal'
