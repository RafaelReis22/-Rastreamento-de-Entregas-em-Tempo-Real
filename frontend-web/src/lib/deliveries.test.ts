import { actionsFor, distanceKm, formatAgo, formatKm, isActive, pipeline, routeProgress, shortId, type DeliveryOrder } from './deliveries'

const order = (over: Partial<DeliveryOrder>): DeliveryOrder => ({
  id: 'd100e840-0000-4000-a000-000000000001',
  customerId: 'c1',
  delivererId: 'a1',
  customerName: 'Ana Ribeiro',
  delivererName: 'Carlos Silva',
  status: 'IN_TRANSIT',
  originAddress: 'Av. Paulista, 1578',
  destAddress: 'R. Oscar Freire, 950',
  originLat: -23.561684,
  originLng: -46.655981,
  destLat: -23.5682,
  destLng: -46.6675,
  notes: null,
  createdAt: '2026-11-30T14:00:00',
  updatedAt: null,
  acceptedAt: null,
  deliveredAt: null,
  cancelledAt: null,
  ...over
})

describe('ações por status', () => {
  it('oferece só o próximo passo e a saída de problema', () => {
    expect(actionsFor('PENDING').map((a) => a.target)).toEqual(['ACCEPTED', 'CANCELLED'])
    expect(actionsFor('IN_TRANSIT').map((a) => a.target)).toEqual(['DELIVERED', 'FAILED'])
    expect(actionsFor('DELIVERED')).toEqual([])
  })

  it('pede confirmação para o que encerra a entrega', () => {
    const byTarget = Object.fromEntries(actionsFor('IN_TRANSIT').map((a) => [a.target, a]))
    expect(byTarget.DELIVERED.confirm).toBe(true)
    expect(byTarget.FAILED.kind).toBe('danger')
    expect(actionsFor('PENDING')[0].confirm).toBe(false)
  })

  it('considera ativas só as entregas que ainda podem mudar', () => {
    expect(isActive('ACCEPTED')).toBe(true)
    expect(isActive('CANCELLED')).toBe(false)
  })
})

describe('pipeline', () => {
  it('conta por etapa e junta canceladas e falhas em problemas', () => {
    const p = pipeline([
      order({ status: 'PENDING' }),
      order({ status: 'IN_TRANSIT' }),
      order({ status: 'IN_TRANSIT' }),
      order({ status: 'DELIVERED' }),
      order({ status: 'CANCELLED' }),
      order({ status: 'FAILED' })
    ])
    expect(p.counts.IN_TRANSIT).toBe(2)
    expect(p.counts.PENDING).toBe(1)
    expect(p.problems).toBe(2)
    expect(p.active).toBe(3)
  })
})

describe('distância e progresso', () => {
  it('calcula distância em linha reta', () => {
    const d = distanceKm({ lat: -23.561684, lng: -46.655981 }, { lat: -23.5682, lng: -46.6675 })
    expect(d).toBeGreaterThan(1.3)
    expect(d).toBeLessThan(1.5)
  })

  it('mede o progresso pela posição ao vivo, sem passar dos limites', () => {
    const o = order({})
    expect(routeProgress(o, null)).toBe(0)
    expect(routeProgress(o, { lat: -23.5682, lng: -46.6675 })).toBeCloseTo(1)
    const meio = routeProgress(o, { lat: -23.564942, lng: -46.66174 })
    expect(meio).toBeGreaterThan(0.4)
    expect(meio).toBeLessThan(0.6)
    expect(routeProgress(order({ status: 'DELIVERED' }), null)).toBe(1)
  })
})

describe('formatação', () => {
  it('formata distância, tempo relativo e id curto', () => {
    expect(formatKm(0.42)).toBe('420 m')
    expect(formatKm(2.345)).toBe('2,3 km')
    const now = new Date('2026-11-30T14:30:00').getTime()
    expect(formatAgo('2026-11-30T14:30:20', now)).toBe('agora')
    expect(formatAgo('2026-11-30T14:18:00', now)).toBe('há 12 min')
    expect(formatAgo('2026-11-30T12:00:00', now)).toBe('há 2 h')
    expect(shortId('d100e840-0000-4000-a000-000000000001')).toBe('000001')
  })
})
