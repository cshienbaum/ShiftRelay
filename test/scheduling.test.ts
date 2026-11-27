import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../actions.ts'
import { seed, type State } from '../model.ts'
import { coverage, recommend } from '../scheduling.ts'

const change = (state: State, data: Record<string, unknown>) => apply(state, { ...data, revision: state.revision })
const cancelIntake = (state: State) => change(state, { action: 'cancel', shiftId: 'intake', volunteerId: 'morgan' })

test('recovery backfills the original role and waits for both volunteers', () => {
  const state = cancelIntake(seed())
  const intake = state.shifts.find(shift => shift.id === 'intake')!
  const packing = state.shifts.find(shift => shift.id === 'packing')!
  assert.equal(coverage(state, intake), 0)
  assert.deepEqual(recommend(state, intake), [
    { volunteerId: 'maya', from: 'packing', to: 'intake' },
    { volunteerId: 'jordan', to: 'packing' },
  ])
  change(state, { action: 'offer', shiftId: intake.id })
  const offerId = state.offer!.id
  change(state, { action: 'confirm', offerId, volunteerId: 'maya' })
  assert.equal(coverage(state, intake), 0)
  assert.equal(coverage(state, packing), 3)
  change(state, { action: 'confirm', offerId, volunteerId: 'jordan' })
  assert.equal(coverage(state, intake), 1)
  assert.equal(coverage(state, packing), 3)
  assert.equal(state.offer, null)
  assert.ok(state.signups.some(s => s.volunteerId === 'jordan' && s.shiftId === 'packing' && s.status === 'confirmed'))
})

test('an eligible direct standby takes priority', () => {
  const state = cancelIntake(seed())
  const intake = state.shifts.find(shift => shift.id === 'intake')!
  const volunteer = state.volunteers.find(v => v.id === 'sam')!
  volunteer.skills.push('Intake')
  state.signups.push({ shiftId: intake.id, volunteerId: volunteer.id, status: 'waitlisted' })
  assert.deepEqual(recommend(state, intake), [{ volunteerId: 'sam', to: 'intake' }])
})

test('does not leave a hole in the original role if no standby is eligible', () => {
  const state = cancelIntake(seed())
  state.volunteers.find(v => v.id === 'jordan')!.availableFrom = '10:00'
  assert.deepEqual(recommend(state, state.shifts[0]), [])
})

test('rejects overlaps, invalid dates, and stale edits', () => {
  const state = cancelIntake(seed())
  assert.throws(() => change(state, { action: 'signup', shiftId: 'intake', volunteerId: 'maya' }), /overlaps/i)
  assert.throws(() => change(state, { action: 'publish', date: '2099-02-30', start: '09:00', end: '10:00' }), /valid date/i)
  assert.throws(() => apply(state, { action: 'reset', revision: -1 }), /out of date/i)
})

test('declining keeps the current roster and allows a new recovery', () => {
  const state = cancelIntake(seed())
  change(state, { action: 'offer', shiftId: 'intake' })
  const offerId = state.offer!.id
  change(state, { action: 'confirm', volunteerId: 'maya', offerId })
  change(state, { action: 'decline', volunteerId: 'jordan', offerId })
  assert.equal(coverage(state, state.shifts[0]), 0)
  assert.equal(coverage(state, state.shifts[1]), 3)
  assert.equal(state.offer, null)
})

test('verified minutes must fit within the scheduled duration', () => {
  const state = seed()
  const data = { action: 'attendance', shiftId: 'past', volunteerId: 'maya', status: 'attended' }
  assert.throws(() => change(state, { ...data, minutes: 121 }), /scheduled shift duration/i)
  change(state, { ...data, minutes: 75 })
  assert.equal(state.signups.find(s => s.shiftId === 'past' && s.volunteerId === 'maya')?.minutes, 75)
})
