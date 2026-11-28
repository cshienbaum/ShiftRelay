export type Volunteer = {
  id: string
  name: string
  email: string
  skills: string[]
  interests: string[]
  availableFrom: string
  availableUntil: string
  flexible: boolean
}
export type Shift = {
  id: string
  event: string
  role: string
  date: string
  start: string
  end: string
  capacity: number
  training: string
}
export type Signup = {
  shiftId: string
  volunteerId: string
  status: 'confirmed' | 'waitlisted' | 'attended' | 'no-show'
  minutes?: number
}
export type Move = { volunteerId: string; from?: string; to: string }
export type Offer = { id: string; moves: Move[]; accepted: string[] }
export type State = { revision: number; organization?: string; volunteers: Volunteer[]; shifts: Shift[]; signups: Signup[]; offer: Offer | null }

export function localDay(offset = 0) {
  const now = new Date()
  now.setDate(now.getDate() + offset)
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

export function seed(revision = 0): State {
  const people = [
    ['morgan', 'Morgan Lee', ['Intake'], ['Intake'], false],
    ['maya', 'Maya Chen', ['Intake'], ['Packing'], true],
    ['eli', 'Eli Brooks', [], ['Packing'], false],
    ['nora', 'Nora Rivera', [], ['Packing'], false],
    ['jordan', 'Jordan Bell', [], ['Packing'], false],
    ['sam', 'Sam Patel', ['Sorting'], ['Sorting'], false],
  ] as const
  const volunteers = people.map(([id, name, skills, interests, flexible]) => ({
    id, name, skills: [...skills], interests: [...interests], flexible,
    email: id + '@example.test', availableFrom: '08:00', availableUntil: '17:00',
  }))
  const daysUntilSaturday = (6 - new Date().getDay() + 7) % 7 || 7
  const distribution = { event: 'Saturday Service Day', date: localDay(daysUntilSaturday), start: '09:00', end: '11:00' }
  return {
    revision, volunteers, offer: null,
    shifts: [
      { ...distribution, id: 'intake', role: 'Intake', capacity: 1, training: 'Intake' },
      { ...distribution, id: 'packing', role: 'Packing', capacity: 3, training: '' },
      { id: 'sorting', event: 'Donation Sorting', role: 'Sorting', date: localDay(3), start: '13:00', end: '15:00', capacity: 2, training: 'Sorting' },
      { id: 'past', event: 'Community Service Day', role: 'Packing', date: localDay(-2), start: '09:00', end: '11:00', capacity: 3, training: '' },
    ],
    signups: [
      { shiftId: 'intake', volunteerId: 'morgan', status: 'confirmed' },
      ...['maya', 'eli', 'nora'].map(volunteerId => ({ shiftId: 'packing', volunteerId, status: 'confirmed' as const })),
      { shiftId: 'packing', volunteerId: 'jordan', status: 'waitlisted' },
      { shiftId: 'past', volunteerId: 'maya', status: 'attended', minutes: 120 },
      { shiftId: 'past', volunteerId: 'eli', status: 'attended', minutes: 90 },
      { shiftId: 'past', volunteerId: 'nora', status: 'no-show' },
    ],
  }
}
