'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api } from '../lib/api'
import type { DeliveryOrder, DeliveryStatus } from '../lib/deliveries'

const POLL_MS = 15_000

interface OrdersState {
  status: 'loading' | 'ready' | 'error'
  orders: DeliveryOrder[]
  error: string | null
  fetchedAt: Date | null
}

/**
 * Lista de pedidos do delivery-service, atualizada a cada 15 s
 * (status também muda pelo app do entregador, fora deste console).
 */
export function useOrders(enabled: boolean) {
  const [state, setState] = useState<OrdersState>({ status: 'loading', orders: [], error: null, fetchedAt: null })
  const alive = useRef(true)

  const reload = useCallback(async () => {
    try {
      const orders = await api.listOrders()
      if (alive.current) setState({ status: 'ready', orders, error: null, fetchedAt: new Date() })
    } catch (err) {
      if (!alive.current) return
      const message = err instanceof ApiError ? err.message : 'Não foi possível carregar as entregas.'
      // Mantém a última lista conhecida na tela; só troca para erro se nunca carregou.
      setState((prev) => ({ ...prev, status: prev.orders.length ? 'ready' : 'error', error: message }))
    }
  }, [])

  useEffect(() => {
    alive.current = true
    if (!enabled) return
    reload()
    const timer = setInterval(reload, POLL_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [enabled, reload])

  /** Muda o status e já atualiza a lista local com a resposta do servidor. */
  const changeStatus = useCallback(async (id: string, target: DeliveryStatus) => {
    const updated = await api.updateStatus(id, target)
    setState((prev) => ({ ...prev, orders: prev.orders.map((o) => (o.id === id ? updated : o)) }))
    return updated
  }, [])

  return { ...state, reload, changeStatus }
}
