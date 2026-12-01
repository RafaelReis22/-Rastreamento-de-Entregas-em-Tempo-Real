// Regras de exibição e de operação das entregas, sem React, para serem testadas isoladamente.
// As transições espelham DeliveryWorkflow no delivery-service.

export type DeliveryStatus = 'PENDING' | 'ACCEPTED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED' | 'FAILED'

export interface DeliveryOrder {
  id: string
  customerId: string
  delivererId: string | null
  customerName: string | null
  delivererName: string | null
  status: DeliveryStatus
  originAddress: string
  destAddress: string
  originLat: number | null
  originLng: number | null
  destLat: number | null
  destLng: number | null
  notes: string | null
  createdAt: string | null
  updatedAt: string | null
  acceptedAt: string | null
  deliveredAt: string | null
  cancelledAt: string | null
}

export interface LatLng {
  lat: number
  lng: number
}

export interface LivePosition extends LatLng {
  speedKmh: number | null
  receivedAt: number
}

export type Tone = 'pending' | 'neutral' | 'route' | 'done' | 'problem' | 'muted'

export const STATUS_META: Record<DeliveryStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Aguardando aceite', tone: 'pending' },
  ACCEPTED: { label: 'Aceita', tone: 'neutral' },
  PICKED_UP: { label: 'Coletada', tone: 'route' },
  IN_TRANSIT: { label: 'Em rota', tone: 'route' },
  DELIVERED: { label: 'Entregue', tone: 'done' },
  CANCELLED: { label: 'Cancelada', tone: 'muted' },
  FAILED: { label: 'Falhou', tone: 'problem' }
}

/** Etapas do fluxo normal, na ordem em que acontecem. */
export const FLOW: DeliveryStatus[] = ['PENDING', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED']

const NEXT: Record<DeliveryStatus, DeliveryStatus[]> = {
  PENDING: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'FAILED'],
  IN_TRANSIT: ['DELIVERED', 'FAILED'],
  DELIVERED: [],
  CANCELLED: [],
  FAILED: []
}

export const isActive = (status: DeliveryStatus) => NEXT[status].length > 0
export const isTracked = (status: DeliveryStatus) => status === 'PICKED_UP' || status === 'IN_TRANSIT'

export interface StatusAction {
  target: DeliveryStatus
  label: string
  kind: 'primary' | 'danger'
  /** Ações que encerram a entrega pedem confirmação. */
  confirm: boolean
}

const ACTION_LABEL: Partial<Record<DeliveryStatus, string>> = {
  ACCEPTED: 'Aceitar entrega',
  PICKED_UP: 'Confirmar coleta',
  IN_TRANSIT: 'Iniciar rota',
  DELIVERED: 'Confirmar entrega',
  CANCELLED: 'Cancelar entrega',
  FAILED: 'Registrar falha'
}

export function actionsFor(status: DeliveryStatus): StatusAction[] {
  return NEXT[status].map((target) => ({
    target,
    label: ACTION_LABEL[target] ?? target,
    kind: target === 'CANCELLED' || target === 'FAILED' ? 'danger' : 'primary',
    confirm: target === 'CANCELLED' || target === 'FAILED' || target === 'DELIVERED'
  }))
}

/** Contagem por etapa para o resumo da operação; canceladas e falhas somam em "problemas". */
export function pipeline(orders: DeliveryOrder[]) {
  const counts = Object.fromEntries(FLOW.map((s) => [s, 0])) as Record<DeliveryStatus, number>
  let problems = 0
  for (const o of orders) {
    if (o.status === 'CANCELLED' || o.status === 'FAILED') problems += 1
    else counts[o.status] += 1
  }
  return { counts, problems, active: orders.filter((o) => isActive(o.status)).length }
}

const EARTH_KM = 6371

/** Distância em linha reta (Haversine), em km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

export const origin = (o: DeliveryOrder): LatLng | null =>
  o.originLat != null && o.originLng != null ? { lat: o.originLat, lng: o.originLng } : null

export const destination = (o: DeliveryOrder): LatLng | null =>
  o.destLat != null && o.destLng != null ? { lat: o.destLat, lng: o.destLng } : null

/**
 * Quanto do trajeto já foi feito (0 a 1), pela posição ao vivo.
 * Sem posição: 0 antes da coleta, 1 depois de entregue.
 */
export function routeProgress(o: DeliveryOrder, live: LatLng | null): number {
  if (o.status === 'DELIVERED') return 1
  const from = origin(o)
  const to = destination(o)
  if (!from || !to || !live) return 0
  const total = distanceKm(from, to)
  if (total === 0) return 1
  const remaining = distanceKm(live, to)
  return Math.min(Math.max(1 - remaining / total, 0), 1)
}

export const shortId = (id: string) => id.slice(-6).toUpperCase()

export const displayName = (name: string | null, fallback: string) => (name && name.trim() ? name : fallback)

export function initials(name: string | null) {
  if (!name) return '?'
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** "14:32" a partir de um LocalDateTime do backend ("2026-11-30T14:32:10"). */
export function formatTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : timeFmt.format(d)
}

/** "há 12 min", "agora", "há 2 h" para tempos recentes. */
export function formatAgo(iso: string | null, now: number = Date.now()): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const min = Math.round((now - t) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  return `há ${Math.floor(min / 60)} h`
}

export function formatKm(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`
}
