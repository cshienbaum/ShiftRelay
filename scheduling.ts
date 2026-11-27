import { localDay, type Move, type Shift, type State, type Volunteer } from './model.ts'

export function coverage(state: State, shift: Shift) {
  return state.signups.filter(s => s.shiftId === shift.id && s.status !== 'waitlisted').length
}

export function eligibility(state: State, volunteer: Volunteer, shift: Shift, ignoredShift?: string) {
  if (shift.date < localDay()) return 'This shift has already ended.'
  if (shift.training && !volunteer.skills.includes(shift.training)) return 'Requires ' + shift.training + ' training.'
  if (volunteer.availableFrom > shift.start || volunteer.availableUntil < shift.end) return 'Outside your availability.'
  const overlaps = state.shifts.some(other =>
    other.id !== ignoredShift && other.date === shift.date && other.start < shift.end && shift.start < other.end &&
    state.signups.some(s => s.shiftId === other.id && s.volunteerId === volunteer.id && s.status === 'confirmed'),
  )
  return overlaps ? 'Overlaps a confirmed shift.' : ''
}

export function recommend(state: State, target: Shift): Move[] {
  if (coverage(state, target) >= target.capacity || target.date < localDay()) return []
  function waiting(shift: Shift, exclude?: string) {
    return state.signups
      .filter(s => s.shiftId === shift.id && s.status === 'waitlisted' && s.volunteerId !== exclude)
      .map(s => state.volunteers.find(person => person.id === s.volunteerId)!)
      .find(person => !eligibility(state, person, shift))
  }
  const direct = waiting(target)
  if (direct) return [{ volunteerId: direct.id, to: target.id }]

  // Only move a confirmed volunteer if a qualified standby can also fill the spot they leave.
  for (const assignment of state.signups) {
    if (assignment.status !== 'confirmed' || assignment.shiftId === target.id) continue
    const source = state.shifts.find(shift => shift.id === assignment.shiftId)!
    if (source.event !== target.event || source.date !== target.date) continue
    const person = state.volunteers.find(volunteer => volunteer.id === assignment.volunteerId)!
    if (!person.flexible || eligibility(state, person, target, source.id)) continue
    const backfill = waiting(source, person.id)
    if (backfill) return [
      { volunteerId: person.id, from: source.id, to: target.id },
      { volunteerId: backfill.id, to: source.id },
    ]
  }
  return []
}
