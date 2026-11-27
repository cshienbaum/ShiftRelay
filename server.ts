import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { seed, type State } from './model.ts'
import { apply } from './actions.ts'
import { coverage, recommend } from './scheduling.ts'

const database = process.env.SHIFTRELAY_DB ?? new URL('./data/shiftrelay.sqlite', import.meta.url)
if (!process.env.SHIFTRELAY_DB) mkdirSync(new URL('./data/', import.meta.url), { recursive: true })
const db = new DatabaseSync(database)
db.exec('CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL)')
db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, ?)').run(JSON.stringify(seed()))
const read = db.prepare('SELECT state FROM workspace WHERE id = 1')
const write = db.prepare('UPDATE workspace SET state = ? WHERE id = 1')
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']],
])

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  const path = request.url?.split('?')[0] ?? ''
  const json = (status: number, payload: unknown) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(payload))
  }
  const host = request.headers.host ?? ''
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return json(403, { error: 'Open the app from its local address.' })
  if (request.method === 'POST' && request.headers.origin && request.headers.origin !== 'http://' + host) {
    return json(403, { error: 'Open the app from its local address.' })
  }
  try {
    if (path === '/api/state' && request.method === 'GET') {
      const state = JSON.parse(String(read.get()!.state)) as State
      return json(200, { state, plans: Object.fromEntries(state.shifts.map(shift => [shift.id, recommend(state, shift)])) })
    }
    if (path === '/api/preview' && request.method === 'GET') {
      const state = JSON.parse(String(read.get()!.state)) as State
      const query = new URL(request.url!, 'http://127.0.0.1').searchParams
      const shift = state.shifts.find(item => item.id === query.get('shift'))
      if (!shift) return json(404, { error: 'Choose an existing shift.' })
      const group = state.shifts.filter(item => item.event === shift.event && item.date === shift.date)
      const totals = () => ({
        covered: group.reduce((sum, item) => sum + coverage(state, item), 0),
        required: group.reduce((sum, item) => sum + item.capacity, 0),
      })
      const before = totals()
      if (query.get('person') === 'extra') shift.capacity += 1
      else {
        const index = state.signups.findIndex(s => s.shiftId === shift.id && s.volunteerId === query.get('person') && s.status === 'confirmed')
        if (index < 0) return json(400, { error: 'Select a confirmed volunteer or add one required spot.' })
        state.signups.splice(index, 1)
      }
      return json(200, { before, after: totals(), moves: recommend(state, shift) })
    }
    if (path === '/api/action' && request.method === 'POST') {
      if (request.headers['content-type'] !== 'application/json') return json(415, { error: 'Expected JSON.' })
      const chunks: Buffer[] = []
      let total = 0
      for await (const chunk of request) {
        total += chunk.length
        if (total > 16000) return json(413, { error: 'Input is too large.' })
        chunks.push(chunk)
      }
      const payload = JSON.parse(Buffer.concat(chunks).toString())
      if (!payload || Array.isArray(payload) || typeof payload !== 'object') return json(400, { error: 'Choose a valid action.' })
      db.exec('BEGIN IMMEDIATE')
      try {
        const state = apply(JSON.parse(String(read.get()!.state)), payload)
        write.run(JSON.stringify(state))
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      return json(200, { ok: true })
    }
    const asset = request.method === 'GET' && assets.get(path)
    if (asset) {
      response.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' })
      return response.end(readFileSync(new URL('./public/' + asset[0], import.meta.url)))
    }
    json(404, { error: 'Page not found.' })
  } catch (error) {
    json(400, { error: error instanceof Error ? error.message : 'The action could not be completed.' })
  }
})
server.listen(Number(process.env.PORT ?? 4310), '127.0.0.1', () => {
  console.log('ShiftRelay is running at http://127.0.0.1:' + (process.env.PORT ?? 4310))
})
