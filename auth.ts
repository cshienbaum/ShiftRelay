import { randomBytes } from 'node:crypto'
import type { State } from './model.ts'

export const accounts = [
  { email: 'avery@example.test', password: 'RelayStaff24!', role: 'staff', name: 'Avery Brooks', volunteerId: '' },
  { email: 'maya@example.test', password: 'RelayMaya24!', role: 'volunteer', name: 'Maya Chen', volunteerId: 'maya' }
] as const
type Account = typeof accounts[number]
const sessions = new Map<string, { account: Account; until: number }>()
export function startSession(account: Account) {
  const now = Date.now()
  for (const [key, value] of sessions) if (value.until <= now) sessions.delete(key)
  const token = randomBytes(32).toString('hex')
  sessions.set(token, {account, until: now + 8 * 3600000})
  return token
}
export function currentAccount(token: string) {
  const session = sessions.get(token)
  return session && session.until > Date.now() ? session.account : undefined
}
export function endSession(token: string) { sessions.delete(token) }
export function personalState(state: State, id: string) {
  const moves = state.offer?.moves.filter(move => move.volunteerId === id)
  return {...state, volunteers: state.volunteers.filter(person => person.id === id),
    signups: state.signups.filter(entry => entry.volunteerId === id),
    offer: moves?.length && state.offer ? {...state.offer, moves, accepted: state.offer.accepted.filter(person => person === id)} : null}
}
