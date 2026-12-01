'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { ApiError, api, bindSession, loadSession, type Session } from '../lib/api'
import {
  FLOW, STATUS_META, displayName, isActive, isTracked, pipeline, shortId,
  type DeliveryOrder, type DeliveryStatus, type StatusAction
} from '../lib/deliveries'
import { useOrders } from '../hooks/useOrders'
import { useLiveTracking, type LiveStatus } from '../hooks/useLiveTracking'
import { LoginScreen } from '../components/LoginScreen'
import { OrdersTable } from '../components/OrdersTable'
import { OrderDetail } from '../components/OrderDetail'
import { ConfirmDialog, StatePanel } from '../components/ui'

// Leaflet precisa do navegador; o mapa só carrega no cliente.
const FleetMap = dynamic(() => import('../components/FleetMap'), {
  ssr: false,
  loading: () => <div className="rt-map rt-map--loading">Carregando mapa…</div>
})

type Filter = 'ACTIVE' | DeliveryStatus | 'PROBLEMS' | 'ALL'

const LIVE_LABEL: Record<LiveStatus, string> = {
  idle: 'Desconectado',
  connecting: 'Conectando…',
  live: 'Ao vivo',
  reconnecting: 'Reconectando…'
}

const dateFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

export default function Home() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const stored = loadSession()
    bindSession(stored, setSession)
    setSession(stored)
    setReady(true)
  }, [])

  if (!ready) return null
  return session ? <Console session={session} /> : <LoginScreen />
}

function Console({ session }: { session: Session }) {
  const { status, orders, error, fetchedAt, reload, changeStatus } = useOrders(true)
  const trackedIds = useMemo(() => orders.filter((o) => isTracked(o.status)).map((o) => o.id), [orders])
  const live = useLiveTracking(trackedIds, true)

  const [filter, setFilter] = useState<Filter>('ACTIVE')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pending, setPending] = useState<{ order: DeliveryOrder; action: StatusAction } | null>(null)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>()

  const showNotice = useCallback((kind: 'ok' | 'error', text: string) => {
    clearTimeout(noticeTimer.current)
    setNotice({ kind, text })
    noticeTimer.current = setTimeout(() => setNotice(null), 6000)
  }, [])
  useEffect(() => () => clearTimeout(noticeTimer.current), [])

  const summary = useMemo(() => pipeline(orders), [orders])
  const visible = useMemo(() => orders.filter((o) => {
    if (filter === 'ALL') return true
    if (filter === 'ACTIVE') return isActive(o.status)
    if (filter === 'PROBLEMS') return o.status === 'CANCELLED' || o.status === 'FAILED'
    return o.status === filter
  }), [orders, filter])

  const selected = orders.find((o) => o.id === selectedId) ?? visible[0] ?? null
  const mapOrders = useMemo(
    () => orders.filter((o) => isActive(o.status) || o.id === selected?.id),
    [orders, selected?.id]
  )

  const select = (id: string) => {
    setSelectedId(id)
    if (window.matchMedia('(max-width: 1180px)').matches) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      requestAnimationFrame(() => document.getElementById('detalhe')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' }))
    }
  }

  const runAction = async (order: DeliveryOrder, action: StatusAction) => {
    setBusyId(order.id)
    try {
      await changeStatus(order.id, action.target)
      showNotice('ok', `Entrega #${shortId(order.id)}: ${STATUS_META[action.target].label.toLowerCase()}.`)
    } catch (err) {
      showNotice('error', err instanceof ApiError ? err.message : 'Não foi possível atualizar a entrega.')
      reload()
    } finally {
      setBusyId(null)
      setPending(null)
    }
  }

  const requestAction = (order: DeliveryOrder, action: StatusAction) => {
    if (action.confirm) setPending({ order, action })
    else runAction(order, action)
  }

  const advance = (order: DeliveryOrder) => {
    const next = order.status === 'PENDING' ? 'ACCEPTED' : order.status === 'ACCEPTED' ? 'PICKED_UP' : order.status === 'PICKED_UP' ? 'IN_TRANSIT' : null
    if (!next) return
    runAction(order, { target: next, label: '', kind: 'primary', confirm: false })
  }

  const FILTERS: { key: Filter; label: string; count: number }[] = [
    { key: 'ACTIVE', label: 'Em andamento', count: summary.active },
    ...FLOW.map((s) => ({ key: s as Filter, label: STATUS_META[s].label, count: summary.counts[s] })),
    { key: 'PROBLEMS', label: 'Canceladas e falhas', count: summary.problems },
    { key: 'ALL', label: 'Todas', count: orders.length }
  ]

  return (
    <div className="rt-app">
      <a className="rt-skip" href="#conteudo">Pular para o conteúdo</a>
      <header className="rt-header">
        <div className="rt-brand">
          <span className="rt-brand__mark" aria-hidden="true">R</span>
          <span className="rt-brand__name">Rastreio</span>
        </div>
        <span className="rt-header__title">Despacho</span>
        <div className="rt-header__tools">
          <span className={`rt-conn rt-conn--${live.status}`} role="status">
            <span className="rt-conn__dot" aria-hidden="true" />{LIVE_LABEL[live.status]}
          </span>
          <span className="rt-muted rt-small rt-hide-sm">{session.email}</span>
          <button type="button" className="rt-btn rt-btn--ghost rt-btn--sm" onClick={() => api.logout()}>Sair</button>
        </div>
      </header>

      <div className="rt-page">
        <main id="conteudo" className="rt-page__main">
          <div className="rt-page__head">
            <div>
              <span className="rt-muted rt-capitalize">{dateFmt.format(new Date())}</span>
              <h1>Entregas</h1>
            </div>
            {fetchedAt && <span className="rt-muted rt-small">Atualizado às {timeFmt.format(fetchedAt)}</span>}
          </div>

          {status === 'loading' && <StatePanel kind="loading" title="Carregando entregas…" />}
          {status === 'error' && (
            <StatePanel kind="error" title="Não foi possível carregar as entregas." action={<button type="button" className="rt-btn rt-btn--primary" onClick={reload}>Tentar de novo</button>}>
              {error}
            </StatePanel>
          )}

          {status === 'ready' && (
            <>
              {error && <p className="rt-banner" role="alert">A última atualização falhou ({error}). Mostrando os dados de {fetchedAt ? timeFmt.format(fetchedAt) : 'antes'}.</p>}

              <section className="rt-card" aria-labelledby="flow-title">
                <div className="rt-card__head">
                  <h2 id="flow-title">Operação agora</h2>
                  <span className="rt-muted rt-small">{summary.active} em andamento</span>
                </div>
                <ol className="rt-flow">
                  {FLOW.map((s, i) => (
                    <li key={s}>
                      <button type="button" className="rt-flow__step" aria-pressed={filter === s} onClick={() => setFilter(filter === s ? 'ACTIVE' : s)}>
                        <span className="rt-flow__num">{summary.counts[s]}</span>
                        <span className="rt-flow__label">{STATUS_META[s].label}</span>
                        {i < FLOW.length - 1 && <span className="rt-flow__arrow" aria-hidden="true" />}
                      </button>
                    </li>
                  ))}
                  <li className="rt-flow__problems">
                    <button type="button" className="rt-flow__step" aria-pressed={filter === 'PROBLEMS'} onClick={() => setFilter(filter === 'PROBLEMS' ? 'ACTIVE' : 'PROBLEMS')}>
                      <span className={`rt-flow__num${summary.problems ? ' rt-ink--problem' : ''}`}>{summary.problems}</span>
                      <span className="rt-flow__label">Canceladas e falhas</span>
                    </button>
                  </li>
                </ol>
              </section>

              <section className="rt-card rt-card--map" aria-label="Mapa das entregas">
                <FleetMap orders={mapOrders} positions={live.positions} trails={live.trails} selectedId={selected?.id ?? null} onSelect={select} />
                {trackedIds.length > 0 && Object.keys(live.positions).length === 0 && (
                  <p className="rt-map__note">
                    {live.status === 'live' ? 'Conectado. Aguardando sinal de GPS dos entregadores em rota.' : 'Conectando ao rastreamento ao vivo…'}
                  </p>
                )}
              </section>

              <section className="rt-card" aria-labelledby="list-title">
                <div className="rt-card__head">
                  <div className="rt-card__title">
                    <h2 id="list-title">{FILTERS.find((f) => f.key === filter)?.label}</h2>
                    <span className="rt-muted">{visible.length} {visible.length === 1 ? 'entrega' : 'entregas'}</span>
                  </div>
                  <label className="rt-select">
                    <span className="rt-sr-only">Filtrar entregas</span>
                    <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                      {FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label} ({f.count})</option>)}
                    </select>
                  </label>
                </div>
                {visible.length ? (
                  <OrdersTable orders={visible} positions={live.positions} selectedId={selected?.id ?? null} busyId={busyId} onSelect={select} onAdvance={advance} />
                ) : (
                  <StatePanel kind="empty" title="Nenhuma entrega neste filtro.">
                    <button type="button" className="rt-link" onClick={() => setFilter('ALL')}>Ver todas as entregas</button>
                  </StatePanel>
                )}
              </section>
            </>
          )}
        </main>

        <aside id="detalhe" className="rt-page__aside" aria-label="Detalhes da entrega">
          {selected ? (
            <OrderDetail order={selected} live={live.positions[selected.id] ?? null} busy={busyId === selected.id} onAction={requestAction} />
          ) : status === 'ready' ? (
            <StatePanel kind="empty" title="Nenhuma entrega selecionada">Escolha uma entrega na lista ou no mapa.</StatePanel>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending ? `${pending.action.label}?` : ''}
        description={pending ? confirmText(pending.order, pending.action.target) : ''}
        confirmLabel={pending?.action.label ?? ''}
        danger={pending?.action.kind === 'danger'}
        onConfirm={() => runAction(pending!.order, pending!.action)}
        onClose={() => setPending(null)}
      />

      <div className="rt-notice-region" aria-live="polite">
        {notice && (
          <div className={`rt-notice rt-notice--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
            <span>{notice.text}</span>
            <button type="button" className="rt-icon-btn" aria-label="Fechar aviso" onClick={() => setNotice(null)}>×</button>
          </div>
        )}
      </div>
    </div>
  )
}

function confirmText(order: DeliveryOrder, target: DeliveryStatus) {
  const who = displayName(order.customerName, 'o cliente')
  if (target === 'DELIVERED') return `A entrega para ${who} será marcada como concluída e o rastreamento termina.`
  if (target === 'CANCELLED') return `A entrega para ${who} será cancelada. Isso não pode ser desfeito.`
  return `A entrega para ${who} será encerrada como falha. Isso não pode ser desfeito.`
}
