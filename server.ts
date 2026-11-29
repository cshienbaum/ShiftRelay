import { accounts, currentAccount, startSession, endSession, personalState } from './auth.ts'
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
// Upgrade only original sample values. Keep custom names, emails and assignments.
db.exec('BEGIN IMMEDIATE')
try {
  const stored = JSON.parse(String(read.get()!.state)) as State
  const defaults = seed().volunteers
  const previousNames: Record<string,string> = {"morgan":"Morgan Lee","maya":"Maya Chen","eli":"Eli Brooks","nora":"Nora Rivera","jordan":"Jordan Bell","sam":"Sam Patel"}
  let changed = false
  for (const sample of defaults) {
    const person = stored.volunteers.find(item => item.id === sample.id)
    if (!person) continue
    if (person.name === previousNames[sample.id]) { person.name = sample.name; changed = true }
    if (person.email === sample.id + '@example.test' && !stored.volunteers.some(other => other.email === sample.email)) {
      person.email = sample.email
      changed = true
    }
  }
  if (changed) { stored.revision++; write.run(JSON.stringify(stored)) }
  db.exec('COMMIT')
} catch (error) {
  db.exec('ROLLBACK')
  throw error
}
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/login.js', ['login.js','text/javascript']],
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
    const token = /(?:^|; *)relay_session=([a-f0-9]+)/.exec(request.headers.cookie ?? '')?.[1] ?? ''
    const account = currentAccount(token)
    if (path === '/api/login' && request.method === 'POST') {
      if (request.headers['content-type'] !== 'application/json') return json(415, {error:'Expected JSON.'})
      let body = ''
      for await (const bytes of request) {
        body += bytes
        if (body.length > 2048) return json(413, {error:'Input too large.'})
      }
      const credentials = JSON.parse(body)
      const match = accounts.find(item => item.email === String(credentials.email).trim().toLowerCase() && item.password === credentials.password)
      if (!match) return json(401, {error:'Invalid sign-in.'})
      endSession(token)
      response.setHeader('Set-Cookie', 'relay_session=' + startSession(match) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800')
      return json(200,{ok:true})
    }
    if (path.startsWith('/api/') && !account) return json(401,{error:'Sign in to continue.'})
    if (path === '/api/logout' && request.method === 'POST') {
      endSession(token)
      response.setHeader('Set-Cookie','relay_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
      return json(200,{ok:true})
    }
    if (path === '/api/state' && request.method === 'GET') {
      const state = JSON.parse(String(read.get()!.state)) as State
      const viewer = {role:account!.role, name:account!.name, volunteerId:account!.volunteerId}
      if (viewer.role === 'volunteer') return json(200, {viewer, state:personalState(state, viewer.volunteerId), plans:{},
        totals:Object.fromEntries(state.shifts.map(item => [item.id, coverage(state,item)]))})
      return json(200, { viewer, state, plans: Object.fromEntries(state.shifts.map(shift => [shift.id, recommend(state, shift)])) })
    }
    if (path === '/api/preview' && request.method === 'GET') {
      const state = JSON.parse(String(read.get()!.state)) as State
      if (account?.role !== 'staff') return json(403,{error:'Staff access required.'})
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
      if (account?.role === 'volunteer' && (!['profile','confirm','decline','signup','cancel'].includes(payload.action) || payload.volunteerId !== account.volunteerId)) {
        return json(403,{error:'You can only manage your own volunteer profile and registrations.'})
      }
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
    const asset = request.method === 'GET' && (path === '/' && !account ? ['login.html','text/html'] : assets.get(path))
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
