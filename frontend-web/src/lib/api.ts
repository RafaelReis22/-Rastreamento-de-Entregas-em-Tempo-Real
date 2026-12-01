import type { DeliveryOrder, DeliveryStatus } from './deliveries'

/** Endereço do api-gateway. Todas as chamadas do console passam por ele. */
export const GATEWAY_URL = (process.env.NEXT_PUBLIC_GATEWAY_URL ?? 'http://localhost:8080').replace(/\/$/, '')

export interface Session {
  accessToken: string
  refreshToken: string
  email: string
}

interface TokenResponse {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number
}

export interface EtaResponse {
  deliveryId: string
  status: DeliveryStatus
  estimatedMinutes: number | null
  estimatedArrivalTime?: string
  trafficCondition?: string
  basedOn?: 'LIVE_POSITION' | 'ORIGIN'
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const SESSION_KEY = 'rastreio.session'

export function loadSession(): Session | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

export function saveSession(session: Session | null) {
  try {
    if (session) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else window.sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // armazenamento indisponível: a sessão vale só enquanto a página estiver aberta
  }
}

/** Mensagem legível a partir dos formatos de erro dos serviços ({message}, {error} ou {errors}). */
async function readError(res: Response): Promise<string> {
  const fallback: Record<number, string> = {
    401: 'Sua sessão expirou. Entre de novo.',
    403: 'Você não tem permissão para isso.',
    404: 'Não encontrado.',
    409: 'A entrega mudou enquanto você olhava. Atualize e tente de novo.',
    503: 'O serviço está indisponível agora.'
  }
  try {
    const body = await res.json()
    if (typeof body?.message === 'string') return body.message
    if (typeof body?.error === 'string' && body.error !== 'Unauthorized') return body.error
    if (body?.errors && typeof body.errors === 'object') return Object.values(body.errors).join(' ')
  } catch {
    // corpo vazio ou não-JSON
  }
  return fallback[res.status] ?? `Erro ${res.status} ao falar com o servidor.`
}

let session: Session | null = null
let onSessionChange: (s: Session | null) => void = () => {}

export function bindSession(initial: Session | null, listener: (s: Session | null) => void) {
  session = initial
  onSessionChange = listener
}

function setSession(next: Session | null) {
  session = next
  saveSession(next)
  onSessionChange(next)
}

export const currentToken = () => session?.accessToken ?? null

async function send(path: string, init: RequestInit, withAuth: boolean): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (withAuth && session) headers.set('Authorization', `Bearer ${session.accessToken}`)
  try {
    return await fetch(`${GATEWAY_URL}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, `Não foi possível falar com o gateway em ${GATEWAY_URL}. Confira se ele está rodando.`)
  }
}

let refreshing: Promise<boolean> | null = null

/** Troca o refresh token por um novo par; várias chamadas simultâneas compartilham a mesma troca. */
function refreshSession(): Promise<boolean> {
  if (!session) return Promise.resolve(false)
  refreshing ??= (async () => {
    const res = await send('/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: session!.refreshToken }) }, false)
    if (!res.ok) return false
    const tokens = (await res.json()) as TokenResponse
    setSession({ ...session!, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken })
    return true
  })().finally(() => { refreshing = null })
  return refreshing
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init, true)
  if (res.status === 401 && session) {
    const renewed = await refreshSession().catch(() => false)
    if (!renewed) {
      setSession(null)
      throw new ApiError(401, 'Sua sessão expirou. Entre de novo.')
    }
    res = await send(path, init, true)
  }
  if (!res.ok) throw new ApiError(res.status, await readError(res))
  return (res.status === 204 ? undefined : await res.json()) as T
}

async function authenticate(path: string, body: object, email: string) {
  const res = await send(path, { method: 'POST', body: JSON.stringify(body) }, false)
  if (!res.ok) {
    const message = res.status === 401 ? 'E-mail ou senha incorretos.' : await readError(res)
    throw new ApiError(res.status, message)
  }
  const tokens = (await res.json()) as TokenResponse
  setSession({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, email })
}

export const api = {
  login: (email: string, password: string) => authenticate('/v1/auth/login', { email, password }, email),
  register: (email: string, password: string) => authenticate('/v1/auth/register', { email, password, role: 'ADMIN' }, email),
  async logout() {
    try {
      await send('/v1/auth/logout', { method: 'POST' }, true)
    } finally {
      setSession(null)
    }
  },
  listOrders: () => request<DeliveryOrder[]>('/v1/orders'),
  updateStatus: (id: string, status: DeliveryStatus) =>
    request<DeliveryOrder>(`/v1/orders/${id}/status?status=${encodeURIComponent(status)}`, { method: 'POST' }),
  eta: (id: string, position?: { lat: number; lng: number } | null) => {
    const query = position ? `?lat=${position.lat}&lng=${position.lng}` : ''
    return request<EtaResponse>(`/v1/orders/${id}/eta${query}`)
  }
}
