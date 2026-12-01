'use client'

import { actionsFor, displayName, formatAgo, isTracked, routeProgress, shortId, type DeliveryOrder, type LivePosition } from '../lib/deliveries'
import { Avatar, StatusChip } from './ui'

interface OrdersTableProps {
  orders: DeliveryOrder[]
  positions: Record<string, LivePosition>
  selectedId: string | null
  busyId: string | null
  onSelect: (id: string) => void
  onAdvance: (order: DeliveryOrder) => void
}

/** Lista de entregas com a próxima etapa de cada uma; ações que encerram ficam no painel de detalhe. */
export function OrdersTable({ orders, positions, selectedId, busyId, onSelect, onAdvance }: OrdersTableProps) {
  return (
    <div className="rt-table-wrap">
      <table className="rt-table">
        <thead>
          <tr>
            <th scope="col">Cliente</th>
            <th scope="col">Entregador</th>
            <th scope="col">Etapa</th>
            <th scope="col">Trajeto</th>
            <th scope="col">Criada</th>
            <th scope="col"><span className="rt-sr-only">Ação</span></th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const live = positions[order.id] ?? null
            const progress = routeProgress(order, live)
            const next = actionsFor(order.status).find((a) => a.kind === 'primary' && !a.confirm)
            const isSelected = order.id === selectedId
            return (
              <tr key={order.id} className={isSelected ? 'is-selected' : undefined} onClick={() => onSelect(order.id)}>
                <td>
                  <button type="button" className="rt-rowlink" aria-current={isSelected ? 'true' : undefined} onClick={(e) => { e.stopPropagation(); onSelect(order.id) }}>
                    <Avatar name={order.customerName} />
                    <span className="rt-rowlink__text">
                      <span className="rt-strong">{displayName(order.customerName, 'Cliente sem nome')}</span>
                      <span className="rt-muted rt-small">#{shortId(order.id)}, {order.destAddress}</span>
                    </span>
                  </button>
                </td>
                <td className={order.delivererName ? 'rt-nowrap' : 'rt-muted rt-nowrap'}>{displayName(order.delivererName, 'Sem entregador')}</td>
                <td><StatusChip status={order.status} live={Boolean(live) && isTracked(order.status)} /></td>
                <td className="rt-progress-cell">
                  {isTracked(order.status) || order.status === 'DELIVERED' ? (
                    <span className="rt-progress" title={live || order.status === 'DELIVERED' ? `${Math.round(progress * 100)}% do trajeto` : 'Aguardando posição do entregador'}>
                      <span className="rt-bar"><span className={`rt-bar__fill${order.status === 'DELIVERED' ? ' rt-fill--done' : ''}`} style={{ width: `${progress * 100}%` }} /></span>
                      <span className="rt-muted rt-small">{live || order.status === 'DELIVERED' ? `${Math.round(progress * 100)}%` : 'sem sinal'}</span>
                    </span>
                  ) : (
                    <span className="rt-muted rt-small">—</span>
                  )}
                </td>
                <td className="rt-nowrap rt-muted">{formatAgo(order.createdAt)}</td>
                <td className="rt-num">
                  {next && (
                    <button type="button" className="rt-btn rt-btn--sm rt-btn--primary" disabled={busyId === order.id}
                      onClick={(e) => { e.stopPropagation(); onAdvance(order) }}>
                      {busyId === order.id ? 'Aguarde…' : next.label}
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
