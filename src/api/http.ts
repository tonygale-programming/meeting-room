import { isRecord } from '../domain/guards'

export type ApiErrorCode =
  | 'VALIDATION'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INTERNAL'
  /** The request never got a response (offline, DNS, CORS...). */
  | 'NETWORK'

const SERVER_CODES: readonly ApiErrorCode[] = [
  'VALIDATION',
  'CONFLICT',
  'NOT_FOUND',
  'FORBIDDEN',
  'INTERNAL',
]

const CODE_BY_STATUS: Partial<Record<number, ApiErrorCode>> = {
  400: 'VALIDATION',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
}

/**
 * Used when the error body isn't ours (e.g. a proxy's or static host's page), for any request.
 * So a 403 or 404 here can't claim that it is about a booking.
 */
const DEFAULT_MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION: 'Some booking details are invalid.',
  CONFLICT: 'This time has just been booked by someone else.',
  NOT_FOUND: "The booking service isn't available.",
  FORBIDDEN: 'The server refused the request.',
  INTERNAL: 'Something went wrong on the server. Please try again.',
  NETWORK: "Couldn't reach the server. Check your connection and try again.",
}

/** Every failed request becomes an ApiError. The UI branches on `code`, never on `message`. */
export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly details: unknown

  constructor({
    status,
    code,
    message = DEFAULT_MESSAGES[code],
    details,
  }: {
    status: number
    code: ApiErrorCode
    message?: string
    details?: unknown
  }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/** For a 2xx response whose body doesn't match the contract. */
export function unexpectedResponseError(status = 200): ApiError {
  return new ApiError({
    status,
    code: 'INTERNAL',
    message: 'Unexpected response from the server. Please try again.',
  })
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  query?: Record<string, string>
  body?: unknown
  signal?: AbortSignal
}

/**
 * Sends a JSON request and returns the parsed body (`undefined` for an empty body).
 * The result is `unknown` on purpose: callers must check its shape.
 * Throws ApiError for every failure, except cancellation via `signal`, which is rethrown as is.
 */
export async function request(
  path: string,
  { method = 'GET', query, body, signal }: RequestOptions = {},
): Promise<unknown> {
  // Resolve against the page origin so relative paths also work where fetch needs an absolute URL.
  const url = new URL(`${API_BASE_URL}${path}`, window.location.origin)
  for (const [key, value] of Object.entries(query ?? {})) {
    url.searchParams.set(key, value)
  }

  let response: Response
  let text: string
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    // Reading the body is still network I/O: the connection can drop or be aborted here too.
    text = await response.text()
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError({ status: 0, code: 'NETWORK', details: error })
  }

  let data: unknown
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    if (response.ok) throw unexpectedResponseError(response.status)
    data = undefined // An error page that isn't JSON: fall back to status-based defaults.
  }

  if (!response.ok) {
    throw toApiError(response.status, data)
  }
  return data
}

function toApiError(status: number, body: unknown): ApiError {
  const error = isRecord(body) ? body.error : undefined
  if (
    isRecord(error) &&
    SERVER_CODES.includes(error.code as ApiErrorCode) &&
    typeof error.message === 'string'
  ) {
    return new ApiError({
      status,
      code: error.code as ApiErrorCode,
      message: error.message,
      details: error.details,
    })
  }
  return new ApiError({ status, code: CODE_BY_STATUS[status] ?? 'INTERNAL' })
}
