#!/usr/bin/env node
// Simula o GPS dos entregadores em rota para ver o console de despacho ao vivo.
// Entra pelo api-gateway, lê as entregas IN_TRANSIT e envia pings ao tracking-service
// (que publica no Kafka -> websocket-service -> console).
//
// Uso:
//   node infra/scripts/gps-simulator.js --email despacho@exemplo.com --password minhasenha
// Opções: --gateway http://localhost:8080  --intervalo 2000 (ms)  --passos 60
// Se o e-mail não existir, a conta é criada.

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), [])
)
const GATEWAY = (args.gateway ?? process.env.GATEWAY_URL ?? 'http://localhost:8080').replace(/\/$/, '')
const EMAIL = args.email ?? process.env.SIM_EMAIL
const PASSWORD = args.password ?? process.env.SIM_PASSWORD
const INTERVAL_MS = Number(args.intervalo ?? 2000)
const STEPS = Number(args.passos ?? 60)

if (!EMAIL || !PASSWORD) {
  console.error('Informe --email e --password (ou SIM_EMAIL e SIM_PASSWORD).')
  process.exit(1)
}

async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${GATEWAY}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`)
  return data
}

async function token() {
  try {
    return (await call('/v1/auth/login', { method: 'POST', body: { email: EMAIL, password: PASSWORD } })).accessToken
  } catch {
    console.log(`Criando a conta ${EMAIL}…`)
    return (await call('/v1/auth/register', { method: 'POST', body: { email: EMAIL, password: PASSWORD, role: 'ADMIN' } })).accessToken
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const access = await token()
  const orders = (await call('/v1/orders', { token: access })).filter((o) => o.status === 'IN_TRANSIT' && o.originLat != null && o.destLat != null)
  if (!orders.length) {
    console.log('Nenhuma entrega em rota (IN_TRANSIT). Use "Iniciar rota" no console e rode de novo.')
    return
  }
  console.log(`Simulando ${orders.length} entregador(es) por ${STEPS} passos de ${INTERVAL_MS} ms. Ctrl+C para parar.`)

  for (let step = 1; step <= STEPS; step++) {
    const t = step / STEPS
    await Promise.all(orders.map((o) => {
      // Trajeto em linha reta com uma leve curva, para parecer deslocamento em ruas.
      const bend = Math.sin(t * Math.PI) * 0.0015
      return call('/api/v1/tracking/location', {
        method: 'POST',
        token: access,
        body: {
          deliveryId: o.id,
          delivererId: o.delivererId,
          latitude: o.originLat + (o.destLat - o.originLat) * t + bend,
          longitude: o.originLng + (o.destLng - o.originLng) * t - bend,
          speedKmh: 20 + Math.round(Math.random() * 15)
        }
      }).catch((err) => console.error(err.message))
    }))
    process.stdout.write(`\rpasso ${step}/${STEPS}`)
    await sleep(INTERVAL_MS)
  }
  console.log('\nFim da simulação.')
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
