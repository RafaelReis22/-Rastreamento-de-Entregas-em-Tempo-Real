'use client'

import { useEffect, useRef, useState } from 'react'
import { Client, type StompSubscription } from '@stomp/stompjs'
import { GATEWAY_URL, currentToken } from '../lib/api'
import type { LatLng, LivePosition } from '../lib/deliveries'

export type LiveStatus = 'idle' | 'connecting' | 'live' | 'reconnecting'

const TRAIL_LIMIT = 80

/** Endpoint STOMP do websocket-service via gateway (WebSocket puro do SockJS: /ws-tracking/websocket). */
const brokerUrl = (token: string) =>
  `${GATEWAY_URL.replace(/^http/, 'ws')}/ws-tracking/websocket?access_token=${encodeURIComponent(token)}`

function parsePing(body: string): LivePosition | null {
  try {
    const data = JSON.parse(body)
    const lat = Number(data.latitude ?? data.lat)
    const lng = Number(data.longitude ?? data.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    const speed = Number(data.speedKmh ?? data.speed)
    return { lat, lng, speedKmh: Number.isFinite(speed) ? speed : null, receivedAt: Date.now() }
  } catch {
    return null
  }
}

/**
 * Posições ao vivo dos entregadores: assina /topic/tracking/{id} de cada entrega em andamento.
 * Reconecta sozinho se a conexão cair.
 */
export function useLiveTracking(deliveryIds: string[], enabled: boolean) {
  const [status, setStatus] = useState<LiveStatus>('idle')
  const [positions, setPositions] = useState<Record<string, LivePosition>>({})
  const [trails, setTrails] = useState<Record<string, LatLng[]>>({})
  const clientRef = useRef<Client | null>(null)
  const subsRef = useRef<Map<string, StompSubscription>>(new Map())
  const idsKey = deliveryIds.slice().sort().join(',')
  // Muda a cada (re)conexão para refazer as assinaturas.
  const [subscriptionsKey, setSubscriptionsKey] = useState(0)

  // Conexão: uma por sessão.
  useEffect(() => {
    if (!enabled) return
    const token = currentToken()
    if (!token) return

    const client = new Client({
      brokerURL: brokerUrl(token),
      reconnectDelay: 5000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      beforeConnect: () => {
        // O token pode ter sido renovado desde a última tentativa.
        const fresh = currentToken()
        if (fresh) client.brokerURL = brokerUrl(fresh)
      }
    })
    client.onConnect = () => {
      setStatus('live')
      subsRef.current.clear()
      setSubscriptionsKey((k) => k + 1)
    }
    client.onWebSocketClose = () => setStatus((s) => (s === 'idle' ? s : 'reconnecting'))
    client.onStompError = () => setStatus('reconnecting')

    setStatus('connecting')
    client.activate()
    clientRef.current = client
    return () => {
      client.deactivate()
      clientRef.current = null
      subsRef.current.clear()
      setStatus('idle')
    }
  }, [enabled])

  // Assinaturas: acompanham a lista de entregas em andamento.
  useEffect(() => {
    const client = clientRef.current
    if (!client?.connected) return
    const wanted = new Set(idsKey ? idsKey.split(',') : [])
    for (const [id, sub] of Array.from(subsRef.current.entries())) {
      if (!wanted.has(id)) {
        sub.unsubscribe()
        subsRef.current.delete(id)
      }
    }
    for (const id of Array.from(wanted)) {
      if (subsRef.current.has(id)) continue
      const sub = client.subscribe(`/topic/tracking/${id}`, (message) => {
        const ping = parsePing(message.body)
        if (!ping) return
        setPositions((prev) => ({ ...prev, [id]: ping }))
        setTrails((prev) => ({ ...prev, [id]: [...(prev[id] ?? []), { lat: ping.lat, lng: ping.lng }].slice(-TRAIL_LIMIT) }))
      })
      subsRef.current.set(id, sub)
    }
  }, [idsKey, subscriptionsKey, status])

  return { status, positions, trails }
}
