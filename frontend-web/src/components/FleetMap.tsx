'use client'

import { useEffect, useMemo } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { STATUS_META, destination, displayName, initials, origin, type DeliveryOrder, type LatLng, type LivePosition } from '../lib/deliveries'

interface FleetMapProps {
  orders: DeliveryOrder[]
  positions: Record<string, LivePosition>
  trails: Record<string, LatLng[]>
  selectedId: string | null
  onSelect: (id: string) => void
}

const SAO_PAULO: [number, number] = [-23.5635, -46.6705]

const icon = (html: string, size: number) =>
  L.divIcon({ className: 'rt-marker', html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] })

const driverIcon = (order: DeliveryOrder, selected: boolean) =>
  icon(`<span class="rt-pin rt-pin--driver rt-tone--${STATUS_META[order.status].tone}${selected ? ' is-selected' : ''}">${initials(order.delivererName)}</span>`, selected ? 38 : 32)

const pickupIcon = (selected: boolean) => icon(`<span class="rt-pin rt-pin--pickup${selected ? ' is-selected' : ''}">C</span>`, 24)
const dropoffIcon = icon('<span class="rt-pin rt-pin--dropoff">E</span>', 26)

const toTuple = (p: LatLng): [number, number] => [p.lat, p.lng]

/** Enquadra a rota da entrega selecionada, ou todas as entregas quando nada está selecionado. */
function FitView({ points, focusKey }: { points: LatLng[]; focusKey: string }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return
    if (points.length === 1) map.setView(toTuple(points[0]), 15)
    else map.fitBounds(L.latLngBounds(points.map(toTuple)), { padding: [48, 48], maxZoom: 16 })
    // Reenquadra só quando a seleção muda, não a cada ping de GPS.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, map])
  return null
}

export default function FleetMap({ orders, positions, trails, selectedId, onSelect }: FleetMapProps) {
  const selected = orders.find((o) => o.id === selectedId) ?? null

  const focusPoints = useMemo(() => {
    if (selected) {
      const points: (LatLng | null)[] = [origin(selected), positions[selected.id] ?? null, destination(selected)]
      return points.filter((p): p is LatLng => p !== null)
    }
    return orders.map((o): LatLng | null => positions[o.id] ?? origin(o)).filter((p): p is LatLng => p !== null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, orders.length])

  const selectedLive = selected ? positions[selected.id] ?? null : null
  const selectedFrom = selected ? selectedLive ?? origin(selected) : null
  const selectedTo = selected ? destination(selected) : null
  const selectedTrail = selected ? trails[selected.id] ?? [] : []

  return (
    <MapContainer center={SAO_PAULO} zoom={14} scrollWheelZoom className="rt-map" attributionControl>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
      />
      <FitView points={focusPoints} focusKey={selectedId ?? `all-${orders.length}`} />

      {selected && selectedTrail.length > 1 && (
        <Polyline positions={selectedTrail.map(toTuple)} pathOptions={{ color: '#2f5bea', weight: 5, opacity: 0.85 }} />
      )}
      {selectedFrom && selectedTo && (
        <Polyline positions={[toTuple(selectedFrom), toTuple(selectedTo)]} pathOptions={{ color: '#18202f', weight: 3, opacity: 0.55, dashArray: '6 8' }} />
      )}
      {selectedTo && (
        <Marker position={toTuple(selectedTo)} icon={dropoffIcon} keyboard={false}>
          <Tooltip direction="top" offset={[0, -12]}>Entrega: {selected?.destAddress}</Tooltip>
        </Marker>
      )}

      {orders.map((order) => {
        const isSelected = order.id === selectedId
        const live = positions[order.id]
        const start = origin(order)
        const point = live ?? start
        if (!point) return null
        return (
          <Marker
            key={order.id}
            position={toTuple(point)}
            icon={live ? driverIcon(order, isSelected) : pickupIcon(isSelected)}
            eventHandlers={{ click: () => onSelect(order.id) }}
            zIndexOffset={isSelected ? 1000 : 0}
          >
            <Tooltip direction="top" offset={[0, -14]}>
              {live
                ? `${displayName(order.delivererName, 'Entregador')} levando para ${displayName(order.customerName, 'o cliente')}`
                : `Coleta para ${displayName(order.customerName, 'o cliente')}: ${order.originAddress}`}
            </Tooltip>
          </Marker>
        )
      })}
    </MapContainer>
  )
}
