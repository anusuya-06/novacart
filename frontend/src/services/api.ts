import axios, { type AxiosError, type AxiosRequestConfig } from 'axios'

export interface ApiErrorDetail {
  path: string
  message: string
}

/** Error thrown for any failed API call, carrying the server envelope. */
export class ApiError extends Error {
  readonly status: number
  readonly details: ApiErrorDetail[]

  constructor(status: number, message: string, details: ApiErrorDetail[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

interface ErrorEnvelope {
  success: false
  error?: { message?: string; details?: ApiErrorDetail[] }
}

interface SuccessEnvelope<T> {
  success: true
  data: T
}

export const api = axios.create({
  baseURL: '',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

// CSRF: state-changing requests authenticated by cookie must send X-Requested-With.
api.interceptors.request.use((config) => {
  const method = (config.method ?? 'get').toLowerCase()
  if (method !== 'get') {
    config.headers.set('X-Requested-With', 'XMLHttpRequest')
  }
  return config
})

// Endpoints whose 401s are expected during bootstrap / credential entry and
// must NOT clear the auth context.
const IGNORE_401 = ['/api/auth/me', '/api/auth/login', '/api/auth/register']

let unauthorizedHandler: (() => void) | null = null

/** Registered by AuthContext; called on unexpected 401 responses. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

function extractError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const err = error as AxiosError<ErrorEnvelope>
    const status = err.response?.status ?? 0
    const envelope = err.response?.data
    const message =
      envelope?.error?.message ??
      (status === 0
        ? 'Unable to reach the server. Please check your connection and try again.'
        : 'Something went wrong. Please try again.')
    return new ApiError(status, message, envelope?.error?.details ?? [])
  }
  if (error instanceof ApiError) return error
  return new ApiError(0, 'Something went wrong. Please try again.')
}

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const apiError = extractError(error)
    if (apiError.status === 401 && unauthorizedHandler) {
      const url = (axios.isAxiosError(error) ? error.config?.url : '') ?? ''
      const isIgnored = IGNORE_401.some((path) => url.includes(path))
      if (!isIgnored) unauthorizedHandler()
    }
    return Promise.reject(apiError)
  },
)

/** Perform a request and unwrap the `{ success, data }` envelope. */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await api.request<SuccessEnvelope<T>>(config)
  // 204 No Content (e.g. DELETE /cart/items/:id) has no envelope.
  if (response.status === 204 || response.data == null) return undefined as T
  return response.data.data
}

export function apiGet<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  return request<T>({ method: 'GET', url, params })
}

export function apiPost<T>(url: string, body?: unknown): Promise<T> {
  return request<T>({ method: 'POST', url, data: body })
}

export function apiPatch<T>(url: string, body?: unknown): Promise<T> {
  return request<T>({ method: 'PATCH', url, data: body })
}

export function apiDelete<T>(url: string): Promise<T> {
  return request<T>({ method: 'DELETE', url })
}
