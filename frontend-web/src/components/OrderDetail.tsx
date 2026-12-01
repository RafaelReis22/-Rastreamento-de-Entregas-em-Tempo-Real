'use client'

import { useEffect, useState } from 'react'
import { ApiError, api, type EtaResponse } from '../lib/api'
import {
  FLOW, STATUS_META, actionsFor, destination, displayName, distanceKm, formatKm, formatTime, isActive, isTracked,
  origin, routeProgress, shortId, type DeliveryOrder, type DeliveryStatus, type LivePosition, type StatusAction
} from '../lib/deliveries'
import { Avatar, StatusChip } from './ui'

interface OrderDetailProps {
  order: DeliveryOrder
  live: LivePosition | null
  busy: boolean
  onAction: (order: DeliveryOrder, action: StatusAction) => void
}

const ETA_REFRESH_MS = 20_000

/** ETA do delivery-service, recalculado pela posição ao vivo a cada 20 s. */
function useEta(order: DeliveryOrder, live: LivePosition | null) {
  const [eta, setEta] = useState<EtaResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Só há previsão útil depois da coleta, quando o entregador está a caminho do destino.
  const active = isTracked(order.status)
  const hasLive = Boolean(live)

  useEffect(() => {
    setEta(null)
    setError(null)
  }, [order.id])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    const load = () =>
      api.eta(order.id, live ? { lat: live.lat, lng: live.lng } : null)
        .then((r) => { if (!cancelled) { setEta(r); setError(null) } })
        .catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : 'ETA indisponível.') })
    load()
    const timer = setInterval(load, ETA_REFRESH_MS)
    return () => { cancelled = true; clearInterval(timer) }
    // A posição entra a cada 20 s pelo intervalo, não a cada ping.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, order.status, active, hasLive])

  return { eta, error }
}

function secondsAgo(ts: number) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000))
  return s < 60 ? `há ${s} s` : `há ${Math.round(s / 60)} min`
}

/** Linha do tempo: etapas do fluxo com o horário quando o backend registra. */
function Timeline({ order }: { order: DeliveryOrder }) {
  const ended = order.status === 'CANCELLED' || order.status === 'FAILED'
  const reached = ended ? -1 : FLOW.indexOf(order.status)
  const time: Partial<Record<DeliveryStatus, string | null>> = {
    PENDING: order.createdAt,
    ACCEPTED: order.acceptedAt,
    DELIVERED: order.deliveredAt
  }
  const steps = ended
    ? [{ status: 'PENDING' as DeliveryStatus, state: 'done' }, { status: order.status, state: 'problem' }]
    : FLOW.map((status, i) => ({ status, state: i < reached ? 'done' : i === reached ? 'current' : 'todo' }))

  return (
    <ol className="rt-timeline">
      {steps.map(({ status, state }) => (
        <li key={status} className={`rt-timeline__step is-${state}`}>
          <span className="rt-timeline__dot" aria-hidden="true" />
          <span className="rt-timeline__label">{STATUS_META[status].label}</span>
          <span className="rt-muted rt-small">
            {status === order.status && ended ? formatTime(order.cancelledAt ?? order.updatedAt) : formatTime(time[status] ?? null)}
          </span>
          {state === 'current' && <span className="rt-sr-only">(etapa atual)</span>}
        </li>
      ))}
    </ol>
  )
}

export function OrderDetail({ order, live, busy, onAction }: OrderDetailProps) {
  const { eta, error: etaError } = useEta(order, live)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!live) return
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [live])

  const from = origin(order)
  const to = destination(order)
  const total = from && to ? distanceKm(from, to) : null
  const remaining = live && to ? distanceKm(live, to) : null
  const progress = routeProgress(order, live)
  const actions = actionsFor(order.status)

  return (
    <div className="rt-detail">
      <div className="rt-detail__head">
        <div className="rt-detail__who">
          <Avatar name={order.customerName} size="lg" />
          <div>
            <span className="rt-muted">Entrega #{shortId(order.id)}</span>
            <h2 className="rt-detail__name">{displayName(order.customerName, 'Cliente sem nome')}</h2>
          </div>
        </div>
        <StatusChip status={order.status} live={Boolean(live) && isTracked(order.status)} />

        {isActive(order.status) && !isTracked(order.status) && (
          <p className="rt-eta rt-muted rt-small">A previsão de chegada aparece quando o entregador coletar o pedido.</p>
        )}
        {isTracked(order.status) && (
          <div className="rt-eta">
            {eta?.estimatedMinutes != null ? (
              <>
                <span className="rt-eta__value">{eta.estimatedMinutes} min</span>
                <span className="rt-muted rt-small">
                  Chegada prevista às {formatTime(eta.estimatedArrivalTime ?? null)},{' '}
                  {eta.basedOn === 'LIVE_POSITION' ? 'pela posição atual do entregador' : 'estimada a partir do ponto de coleta'}
                </span>
              </>
            ) : (
              <span className="rt-muted rt-small">{etaError ?? 'Calculando a previsão de chegada…'}</span>
            )}
          </div>
        )}

        {actions.length > 0 && (
          <div className="rt-detail__actions">
            {actions.map((action) => (
              <button key={action.target} type="button" disabled={busy}
                className={action.kind === 'primary' ? 'rt-btn rt-btn--primary' : 'rt-btn rt-btn--link-danger'}
                onClick={() => onAction(order, action)}>
                {busy && action.kind === 'primary' ? 'Aguarde…' : action.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rt-detail__body">
        <section aria-labelledby="detail-route">
          <h3 id="detail-route" className="rt-detail__label">Trajeto</h3>
          <div className="rt-box">
            <ul className="rt-route">
              <li><span className="rt-pin rt-pin--pickup rt-pin--inline" aria-hidden="true">C</span><span><span className="rt-muted rt-small">Coleta</span>{order.originAddress}</span></li>
              <li><span className="rt-pin rt-pin--dropoff rt-pin--inline" aria-hidden="true">E</span><span><span className="rt-muted rt-small">Entrega</span>{order.destAddress}</span></li>
            </ul>
            {total != null && (
              <div className="rt-route__progress">
                <div className="rt-bar" role="progressbar" aria-label="Trajeto percorrido" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                  <span className={`rt-bar__fill${order.status === 'DELIVERED' ? ' rt-fill--done' : ''}`} style={{ width: `${progress * 100}%` }} />
                </div>
                <span className="rt-muted rt-small">
                  {remaining != null ? `Faltam ${formatKm(remaining)} de ${formatKm(total)} em linha reta` : `${formatKm(total)} em linha reta`}
                </span>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="detail-driver">
          <h3 id="detail-driver" className="rt-detail__label">Entregador</h3>
          <div className="rt-box rt-driver">
            <Avatar name={order.delivererName} />
            <div>
              <span className={order.delivererName ? 'rt-strong' : 'rt-muted'}>{displayName(order.delivererName, 'Ainda sem entregador')}</span>
              <span className="rt-muted rt-small rt-block">
                {live
                  ? `Última posição ${secondsAgo(live.receivedAt)}${live.speedKmh != null ? `, ${Math.round(live.speedKmh)} km/h` : ''}`
                  : isTracked(order.status) ? 'Aguardando o primeiro sinal de GPS' : 'Sem rastreamento nesta etapa'}
              </span>
            </div>
          </div>
        </section>

        <section aria-labelledby="detail-timeline">
          <h3 id="detail-timeline" className="rt-detail__label">Etapas</h3>
          <div className="rt-box"><Timeline order={order} /></div>
        </section>

        {order.notes && (
          <section aria-labelledby="detail-notes">
            <h3 id="detail-notes" className="rt-detail__label">Observações</h3>
            <p className="rt-box">{order.notes}</p>
          </section>
        )}
      </div>
    </div>
  )
}
