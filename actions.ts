import { randomUUID } from 'node:crypto'
import { localDay, seed, type Shift, type State } from './model.ts'
import { coverage, eligibility, recommend } from './scheduling.ts'

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function field(data: Record<string, unknown>, key: string, required = true) {
  const value = typeof data[key] === 'string' ? data[key].trim() : ''
  check((!required || value) && value.length <= 100, 'Enter a valid ' + key + ' (up to 100 characters).')
  return value
}
const time = /^([01]\d|2[0-3]):[0-5]\d$/
const list = (value: string) => [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]

export function apply(state: State, data: Record<string, unknown>): State {
  check(data.revision === state.revision, 'This page was out of date. Review the latest schedule and try again.')
  if (data.action === 'reset') return seed(state.revision + 1)
  if (data.action === 'organization') {
    state.organization = field(data, 'name')
  } else if (data.action === 'profile') {
    const name = field(data, 'name')
    const email = field(data, 'email').toLowerCase()
    const availableFrom = field(data, 'availableFrom')
    const availableUntil = field(data, 'availableUntil')
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter an email address like name@example.test.')
    check(time.test(availableFrom) && time.test(availableUntil) && availableFrom < availableUntil, 'Availability must end after it starts.')
    const existing = state.volunteers.find(v => v.id === data.volunteerId)
    check(!state.volunteers.some(v => v.email === email && v.id !== existing?.id), 'A profile already uses that email.')
    const updated = {
      id: existing?.id ?? randomUUID(), name, email, availableFrom, availableUntil,
      skills: list(field(data, 'skills', false)), interests: list(field(data, 'interests', false)),
      flexible: data.flexible === true,
    }
    if (existing) {
      const upcoming = state.signups.filter(s => s.volunteerId === existing.id && s.status === 'confirmed')
      for (const signup of upcoming) {
        const shift = state.shifts.find(item => item.id === signup.shiftId)!
        check(shift.date < localDay() || !eligibility(state, updated, shift, shift.id), 'Cancel affected shifts before removing their training or availability.')
      }
      Object.assign(existing, updated)
    } else state.volunteers.push(updated)
  } else if (data.action === 'publish' || data.action === 'edit-shift') {
    const existing = data.action === 'edit-shift' ? state.shifts.find(item => item.id === data.shiftId) : undefined
    check(data.action === 'publish' || existing, 'Choose an existing shift.')
    const date = field(data, 'date')
    const start = field(data, 'start')
    const end = field(data, 'end')
    const capacity = Number(data.capacity)
    const parsed = new Date(date + 'T00:00:00Z')
    check(/^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(+parsed) && parsed.toISOString().slice(0, 10) === date && (date >= localDay() || date === existing?.date), 'Choose a valid date today or later.')
    check(time.test(start) && time.test(end) && start < end, 'The shift must end after it starts.')
    check(Number.isInteger(capacity) && capacity >= 1 && capacity <= 100, 'Enter a staffing target from 1 to 100.')
    const shift: Shift = {
      id: existing?.id ?? randomUUID(), event: field(data, 'event'), role: field(data, 'role'),
      date, start, end, capacity, training: field(data, 'training', false),
    }
    if (existing) {
      check(capacity >= coverage(state, existing), 'The target must cover everyone already registered.')
      for (const signup of state.signups.filter(item => item.shiftId === existing.id)) {
        if (signup.status === 'confirmed' && date >= localDay()) {
          const volunteer = state.volunteers.find(item => item.id === signup.volunteerId)!
          const reason = eligibility(state, volunteer, shift, existing.id)
          check(!reason, volunteer.name + ': ' + reason)
        }
        if (signup.status === 'attended' || signup.status === 'no-show') {
          check(date < localDay(), 'A shift with recorded attendance must stay in the past.')
        }
      }
      Object.assign(existing, shift)
    } else state.shifts.push(shift)
  } else if (data.action === 'confirm' || data.action === 'decline' || data.action === 'withdraw') {
    const offer = state.offer
    check(offer?.id === data.offerId && offer, 'This recovery plan is no longer pending.')
    if (data.action === 'withdraw') state.offer = null
    else {
      const move = offer.moves.find(item => item.volunteerId === data.volunteerId)
      check(move, 'This offer belongs to a different volunteer.')
      if (data.action === 'decline') state.offer = null
      else {
        check(!offer.accepted.includes(move.volunteerId), 'You already accepted this offer.')
        offer.accepted.push(move.volunteerId)
        if (offer.accepted.length === offer.moves.length) {
          const primary = state.shifts.find(s => s.id === offer.moves[0].to)!
          check(JSON.stringify(recommend(state, primary)) === JSON.stringify(offer.moves), 'The schedule changed. Request a new recovery plan.')
          // Persist all changes together after the last acceptance.
          for (const item of offer.moves) {
            state.signups = state.signups.filter(s =>
              !(s.volunteerId === item.volunteerId && (s.shiftId === item.from || s.shiftId === item.to)))
            state.signups.push({ volunteerId: item.volunteerId, shiftId: item.to, status: 'confirmed' })
          }
          state.offer = null
        }
      }
    }
  } else {
    const shift = state.shifts.find(item => item.id === data.shiftId)
    check(shift, 'Choose an existing shift.')
    if (data.action === 'offer') {
      check(!state.offer, 'Resolve the pending recovery plan first.')
      const moves = recommend(state, shift)
      check(moves.length, 'No eligible replacement is available for this opening.')
      state.offer = { id: randomUUID(), moves, accepted: [] }
    } else {
      const volunteer = state.volunteers.find(item => item.id === data.volunteerId)
      check(volunteer, 'Choose an existing volunteer.')
      const signup = state.signups.find(s => s.shiftId === shift.id && s.volunteerId === volunteer.id)
      if (data.action === 'signup') {
        check(!signup, 'You are already registered or on the waitlist for this shift.')
        const reason = eligibility(state, volunteer, shift)
        check(!reason, reason)
        const status = coverage(state, shift) >= shift.capacity ? 'waitlisted' : 'confirmed'
        state.signups.push({ shiftId: shift.id, volunteerId: volunteer.id, status })
      } else if (data.action === 'cancel') {
        check(shift.date >= localDay() && (signup?.status === 'confirmed' || signup?.status === 'waitlisted'), 'Only an upcoming registration can be canceled.')
        state.signups.splice(state.signups.indexOf(signup), 1)
      } else {
        check(data.action === 'attendance' && signup && signup.status !== 'waitlisted', 'Choose a scheduled volunteer for attendance.')
        check(shift.date <= localDay(), 'Attendance can only be recorded on or after the event date.')
        const minutes = Number(data.minutes)
        const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
        check(data.status === 'attended' || data.status === 'no-show', 'Choose an attendance status.')
        if (data.status === 'attended') {
          check(Number.isInteger(minutes) && minutes > 0 && minutes <= toMinutes(shift.end) - toMinutes(shift.start), 'Enter minutes within the scheduled shift duration.')
        }
        signup.status = data.status
        signup.minutes = data.status === 'attended' ? minutes : 0
      }
    }
  }

  // Changes elsewhere in the workspace only invalidate the offer if its plan no longer holds.
  if (state.offer) {
    const target = state.shifts.find(item => item.id === state.offer!.moves[0].to)!
    if (JSON.stringify(recommend(state, target)) !== JSON.stringify(state.offer.moves)) state.offer = null
  }
  state.revision += 1
  return state
}
