import type { ApiFieldError } from '@/types'

const baseUrl = '/api'
let backendReadOnly = false

export function setBackendReadOnly(readOnly: boolean) {
  backendReadOnly = readOnly
}

let accessToken: string | null = null

type ErrorObserver = (error: ApiError, hasSession: boolean) => void
let errorObserver: ErrorObserver | undefined
let backup: { error: ApiError; until: number } | undefined

export function observeApiErrors(observer: ErrorObserver) {
  errorObserver = observer
  return () => { if (errorObserver === observer) errorObserver = undefined }
}

export function setAccessToken(token: string | null) {
  accessToken = token
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors: readonly ApiFieldError[] = [],
    readonly correlationId: string | null = null,
    readonly retryAfter: number | null = null,
    readonly details: unknown = undefined,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

function retryAfterSeconds(value: string | null): number | null {
  if (value === null) return null
  if (/^\d+$/.test(value)) {
    const seconds = Number(value)
    return Number.isSafeInteger(seconds) ? seconds : null
  }
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? Math.max(0, Math.ceil((timestamp - Date.now()) / 1000)) : null
}

function isFieldError(value: unknown): value is ApiFieldError {
  return typeof value === 'object' && value !== null
    && 'field' in value && typeof value.field === 'string'
    && 'message' in value && typeof value.message === 'string'
}

async function responseError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : null
  const envelope = typeof error === 'object' && error !== null ? error : {}
  return new ApiError(
    response.status,
    'code' in envelope && typeof envelope.code === 'string'
      ? envelope.code : response.status >= 500 ? 'BACKEND_UNAVAILABLE' : 'HTTP_ERROR',
    'message' in envelope && typeof envelope.message === 'string'
      ? envelope.message : 'Yêu cầu không thành công.',
    'field_errors' in envelope && Array.isArray(envelope.field_errors)
      ? envelope.field_errors.filter(isFieldError) : [],
    response.headers.get('X-Correlation-ID'),
    retryAfterSeconds(response.headers.get('Retry-After')),
    'details' in envelope ? envelope.details : undefined,
  )
}

type ApiOptions = Omit<RequestInit, 'credentials' | 'redirect' | 'body'> & {
  body?: BodyInit | null
  json?: unknown
  authenticated?: boolean
  transport?: (url: string, init: RequestInit) => Promise<Response>
}

export async function apiRequest(path: string, options: ApiOptions = {}): Promise<Response> {
  if (!path.startsWith('/') || path.startsWith('//')) throw new TypeError('Expected an API path')
  const target = new URL(baseUrl + path, window.location.origin)
  if (!target.pathname.startsWith(baseUrl + '/')) throw new TypeError('Expected an API path')

  const { body, json, authenticated = true, transport = fetch, ...init } = options
  if (body != null && json !== undefined) throw new TypeError('Supply body or json')
  const method = (init.method ?? 'GET').toUpperCase()
  if (backendReadOnly && authenticated && !['GET', 'HEAD', 'OPTIONS'].includes(method)
    && target.pathname !== '/api/auth/logout') {
    throw new ApiError(0, 'BACKEND_UNAVAILABLE', 'Dịch vụ đang ở chế độ chỉ xem.')
  }
  if (backup && backup.until > Date.now() && !['GET', 'HEAD', 'OPTIONS'].includes(method)
    && target.pathname !== '/api/auth/logout') {
    throw backup.error
  }

  const headers = new Headers(init.headers)
  const requestToken = authenticated ? accessToken : null
  headers.delete('Authorization')
  if (requestToken !== null) headers.set('Authorization', `Bearer ${requestToken}`)
  if (json !== undefined) headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await transport(target.pathname + target.search, {
      ...init,
      body: json === undefined ? body : JSON.stringify(json),
      headers,
      credentials: 'omit',
      redirect: 'error',
    })
  } catch (cause) {
    if (init.signal?.aborted) throw cause
    throw new ApiError(0, 'BACKEND_UNAVAILABLE', 'Không thể kết nối đến máy chủ.')
  }
  if (!response.ok) {
    const error = await responseError(response)
    if (error.status === 503 && error.code === 'BACKUP_IN_PROGRESS') {
      backup = { error, until: Date.now() + (error.retryAfter ?? 60) * 1000 }
    }
    errorObserver?.(error, requestToken !== null && requestToken === accessToken)
    throw error
  }
  return response
}

export async function apiJson<T>(path: string, options?: ApiOptions): Promise<T> {
  const response = await apiRequest(path, options)
  return response.json() as Promise<T>
}
