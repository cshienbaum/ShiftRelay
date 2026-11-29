const screen = document.querySelector('#screen')
const notice = document.querySelector('#notice')
let state
let viewer
let totals
let plans
let selected = 'maya'
let busy = false
let reportFilters = {}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const person = id => state.volunteers.find(item => item.id === id)
const shift = id => state.shifts.find(item => item.id === id)
const roster = id => state.signups.filter(s => s.shiftId === id)
const filled = id => totals?.[id] ?? roster(id).filter(s => s.status !== 'waitlisted').length
function today() {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, '0')).join('-')
}
const dateLabel = date => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(date + 'T12:00:00'))
const hours = minutes => (minutes / 60).toLocaleString('en-US', { maximumFractionDigits: 2 })
const serviceTime = minutes => hours(minutes) + (minutes === 60 ? ' hour' : ' hours')
const isOpen = item => item.date >= today()
const option = (value, label, selectedValue) => '<option value="' + esc(value) + '"' + (value === selectedValue ? ' selected' : '') + '>' + esc(label) + '</option>'
const header = (section, title, description) => '<header class="header"><span class="kicker">' + section + '</span><h1>' + title + '</h1><p class="muted">' + description + '</p></header>'
const stat = (number, title) => '<article class="stat"><strong>' + esc(number) + '</strong>' + esc(title) + '</article>'
const button = (label, action, attrs = {}, secondary = false) => '<button type="button" data-action="' + action + '"' +
  Object.entries(attrs).map(([key, value]) => ' data-' + key + '="' + esc(value) + '"').join('') +
  (secondary ? ' class="secondary"' : '') + '>' + esc(label) + '</button>'
const input = (label, name, type = 'text', value = '', required = true) =>
  '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(value) + '"' + (required ? ' required' : '') + '></label>'
const more = (title, content) => '<details class="card"><summary>' + title + '</summary>' + content + '</details>'
const shiftTime = item => esc(dateLabel(item.date) + ' · ' + item.start + '–' + item.end)
const moveList = moves => '<ol>' + moves.map(move => '<li><strong>' + esc(person(move.volunteerId).name) + '</strong> ' +
  (move.from ? 'moves from ' + esc(shift(move.from).role) + ' to ' : 'joins ') + esc(shift(move.to).role) + '</li>').join('') + '</ol>'

function recoveryCard(item) {
  const plan = plans[item.id] ?? []
  if (!isOpen(item) || filled(item.id) >= item.capacity) return ''
  if (state.offer) return ''
  if (!plan.length) return '<p class="muted">No eligible replacement found for this opening.</p>'
  const eventShifts = state.shifts.filter(other => other.event === item.event && other.date === item.date)
  const before = eventShifts.reduce((sum, other) => sum + filled(other.id), 0)
  const target = eventShifts.reduce((sum, other) => sum + other.capacity, 0)
  return '<div class="card highlight"><h3>Recover Coverage</h3><p><strong>Projected event coverage ' + before + '/' + target + ' → ' + (before + 1) + '/' + target +
    '</strong></p><p>' + (plan.length === 2
      ? 'A trained volunteer opted in to switch roles, and an available standby can cover the vacated spot.'
      : 'An eligible standby on this role’s waitlist can fill the opening.') + '</p>' +
    moveList(plan) + button('Send recovery offers', 'offer', { 'shift-id': item.id }) + '</div>'
}

function shiftCard(item) {
  const count = filled(item.id)
  const rows = roster(item.id).map(entry => {
    const volunteer = person(entry.volunteerId)
    const attrs = { 'shift-id': item.id, 'volunteer-id': volunteer.id }
    const status = { 'no-show': 'No-show', attended: 'Attended', confirmed: 'Confirmed', waitlisted: 'Waitlisted' }[entry.status]
    return '<li><div class="row"><span>' + esc(volunteer.name) + ' <span class="pill">' + status + '</span></span>' +
      (isOpen(item) && ['confirmed', 'waitlisted'].includes(entry.status) ? button('Cancel ' + volunteer.name, 'cancel', attrs, true) : '') + '</div>' +
      (item.date <= today() && entry.status !== 'waitlisted'
        ? '<form data-form="attendance" class="no-print"><input type="hidden" name="shiftId" value="' + esc(item.id) +
        '"><input type="hidden" name="volunteerId" value="' + esc(volunteer.id) +
        '"><div class="row"><label>Status<select name="status">' + option('attended', 'Attended', entry.status) + option('no-show', 'No-show', entry.status) +
        '</select></label>' + input('Minutes', 'minutes', 'number', entry.minutes ?? '', false) + '<button>Save attendance</button></div></form>' : '') + '</li>'
  }).join('')
  return '<article class="card"><h3>' + esc(item.role) + '</h3><span class="pill' + (count < item.capacity ? ' gap' : '') + '">' + count + '/' + item.capacity +
    ' staffed</span><p class="muted">' + shiftTime(item) +
    (item.training ? ' · ' + esc(item.training) + ' training' : '') + '</p><ul class="roster">' + (rows || '<li>No registrations yet.</li>') + '</ul>' + recoveryCard(item) + '</article>'
}

function groups(items) {
  const events = Map.groupBy(items, item => JSON.stringify([item.event, item.date]))
  return [...events.values()].map(shifts => {
    const first = shifts[0]
    const count = shifts.reduce((sum, item) => sum + filled(item.id), 0)
    const total = shifts.reduce((sum, item) => sum + item.capacity, 0)
    return '<section class="event"><div class="event-head"><h2>' + esc(first.event) + '</h2><span class="pill' + (count < total ? ' gap' : '') +
      '">' + count + '/' + total + ' staffed</span></div><div class="card-list">' + shifts.map(shiftCard).join('') + '</div></section>'
  }).join('')
}

function previewChoices(id) {
  return option('extra', 'Add one required spot') + roster(id).filter(s => s.status === 'confirmed')
    .map(s => option(s.volunteerId, 'Cancel ' + person(s.volunteerId).name)).join('')
}

function schedule() {
  const upcoming = state.shifts.filter(isOpen).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
  const total = upcoming.reduce((sum, item) => sum + item.capacity, 0)
  const covered = upcoming.reduce((sum, item) => sum + filled(item.id), 0)
  const offer = state.offer
  return header('Coordinator workspace', 'Volunteer schedule', 'Manage service opportunities, review sign-ups, and resolve staffing gaps.') +
    '<div class="stats">' + stat(covered + '/' + total, 'Upcoming spots staffed') + stat(state.volunteers.length, 'Volunteer profiles') +
    stat(state.signups.filter(s => s.status === 'waitlisted' && isOpen(shift(s.shiftId))).length, 'On upcoming waitlists') + '</div>' +
    (offer ? '<section class="card highlight"><h2>Pending recovery</h2><p>' + offer.accepted.length + '/' + offer.moves.length +
      ' volunteers accepted. Assignments change when everyone accepts.</p>' + moveList(offer.moves) +
      '<div class="row"><a class="button" href="#volunteers">Open volunteer portal</a>' +
      button('Withdraw offers', 'withdraw', { 'offer-id': offer.id }, true) + '</div></section>' : '') +
    groups(upcoming)
}

function shiftForm(item) {
  return '<form data-form="' + (item ? 'edit-shift' : 'publish') + '">' +
    (item ? '<input type="hidden" name="shiftId" value="' + esc(item.id) + '">' : '') +
    '<div class="fields">' + input('Event name', 'event', 'text', item?.event) +
    input('Volunteer role', 'role', 'text', item?.role) + input('Date', 'date', 'date', item?.date ?? today()) +
    input('Start time', 'start', 'time', item?.start ?? '09:00') + input('End time', 'end', 'time', item?.end ?? '11:00') +
    input('People needed', 'capacity', 'number', item?.capacity ?? 1) +
    input('Required training (optional)', 'training', 'text', item?.training, false) +
    '</div><button>' + (item ? 'Save shift' : 'Publish shift') + '</button></form>'
}
function opportunities() {
  return header('Planning', 'Manage opportunities', 'Publish a role or update an existing shift.') +
    '<section class="card"><h2>Publish an opportunity</h2>' + shiftForm() + '</section><h2>Existing shifts</h2>' +
    state.shifts.map(item => more(esc(item.event + ' / ' + item.role + ' · ' + item.date), shiftForm(item))).join('')
}
function organization() {
  return header('Settings', 'Organization setup', 'Choose the name volunteers see in this workspace.') +
    '<form class="card" data-form="organization">' + input('Organization name', 'name', 'text', state.organization ?? '') +
    '<button>Save organization</button></form><div class="card"><h2>Set up your program</h2><p><a href="#opportunities">Edit events, roles, staffing and training</a></p><p><a href="#volunteers">Manage volunteer profiles and availability</a></p></div>'
}
function attendance() {
  const past = state.shifts.filter(item => !isOpen(item))
  return header('Service records', 'Attendance', 'Record attendance and verified minutes for completed shifts.') +
    (past.length ? groups(past) : '<p>No completed shifts yet.</p>')
}
function preview() {
  const upcoming = state.shifts.filter(isOpen)
  return header('Planning', 'Coverage preview', 'See how a staffing change would affect an event.') +
    (upcoming.length ? '<section class="card">' + '<p class="muted">Try a cancellation or add one required spot without editing the schedule.</p>' +
      '<form data-form="preview"><div class="row"><label>Shift<select name="shift">' +
      upcoming.map(item => option(item.id, item.event + ' / ' + item.role)).join('') + '</select></label><label>Scenario<select name="person">' +
      previewChoices(upcoming[0]?.id) + '</select></label><button>Preview scenario</button></div></form><div id="preview" aria-live="polite"></div>' + '</section>' : '<p>Publish an upcoming shift to preview its coverage.</p>')
}
function profiles() {
  const volunteer = person(selected)
  const signups = volunteer ? state.signups.filter(s => s.volunteerId === volunteer.id) : []
  const offer = state.offer
  const move = offer?.moves.find(item => item.volunteerId === selected)
  const offered = move ? '<section class="card highlight"><h2>Recovery offer</h2>' + moveList([move]) + '<p>' +
    (offer.accepted.includes(selected) ? 'You accepted. The schedule will update when everyone accepts.' :
      'Accept this assignment to help fill a staffing gap.') + '</p>' +
    (offer.accepted.includes(selected) ? '' : button('Accept assignment', 'confirm', { 'offer-id': offer.id, 'volunteer-id': selected })) + ' ' +
    button('Decline', 'decline', { 'offer-id': offer.id, 'volunteer-id': selected }, true) + '</section>' : ''
  const profileForm = '<form data-form="profile"><input type="hidden" name="volunteerId" value="' + esc(volunteer?.id) + '"><div class="fields">' +
    input('Full name', 'name', 'text', volunteer?.name) + input('Email', 'email', 'email', volunteer?.email) +
    input('Training (separate with commas)', 'skills', 'text', volunteer?.skills.join(', '), false) +
    input('Interests (separate with commas)', 'interests', 'text', volunteer?.interests.join(', '), false) +
    input('Available from', 'availableFrom', 'time', volunteer?.availableFrom ?? '08:00') + input('Available until', 'availableUntil', 'time', volunteer?.availableUntil ?? '17:00') +
    '</div><p><label class="check"><input name="flexible" type="checkbox"' + (volunteer?.flexible ? ' checked' : '') + '> Open to switching roles when a shift needs help</label></p>' +
    '<button>Save profile</button></form>'
  if (!volunteer) return header('Volunteer portal', 'Join the volunteer team', 'Create a volunteer profile to browse and register for opportunities.') +
    '<button class="secondary" data-action="select-profile" data-volunteer-id="maya">Back to profiles</button><div class="card">' + profileForm + '</div>'
  const opportunities = state.shifts.filter(isOpen).map(item => {
    const signup = signups.find(s => s.shiftId === item.id)
    const match = volunteer.interests.some(value => value.toLowerCase() === item.role.toLowerCase())
    const trained = !item.training || volunteer.skills.includes(item.training)
    const available = volunteer.availableFrom <= item.start && volunteer.availableUntil >= item.end
    const overlap = state.shifts.some(other => other.id !== item.id && other.date === item.date &&
      other.start < item.end && item.start < other.end && signups.some(entry => entry.shiftId === other.id && entry.status === 'confirmed'))
    const waiting = filled(item.id) >= item.capacity
    const status = !trained ? 'Requires ' + item.training + ' training' : !available ? 'Outside your availability' :
      overlap ? 'Overlaps a confirmed shift' : match ? 'Matches your interests' : 'Within your availability'
    const attrs = { 'shift-id': item.id, 'volunteer-id': selected }
    return { match, html: '<article class="card"><h3>' + esc(item.event) + '</h3><p>' + esc(item.role) + ' · ' + shiftTime(item) +
      '</p><p class="muted">' + esc(status) + '</p>' + (signup
        ? '<span class="pill">' + esc(signup.status[0].toUpperCase() + signup.status.slice(1)) + '</span> ' +
          (['confirmed', 'waitlisted'].includes(signup.status) ? button('Cancel registration', 'cancel', attrs, true) : '')
        : trained && available && !overlap
          ? button(waiting ? 'Join waitlist' : 'Sign up', 'signup', attrs) : '') + '</article>' }
  }).sort((a, b) => Number(b.match) - Number(a.match))
  const verified = signups.filter(s => s.status === 'attended')
  return header('Volunteer portal', 'Welcome, ' + esc(volunteer.name), 'Find a shift, manage your schedule, and see your verified service hours.') +
    '<section class="profile-banner"><b class="avatar">' + esc(volunteer.name.split(/\s+/).map(part => part[0]).slice(0,2).join('')) + '</b><div><h2>' + esc(volunteer.name) + '</h2><p>' + esc(volunteer.interests.join(', ') || 'Volunteer') + ' · Available ' + esc(volunteer.availableFrom + '–' + volunteer.availableUntil) + '</p></div><strong>' + serviceTime(verified.reduce((sum,s)=>sum+(s.minutes ?? 0),0)) + ' verified</strong></section>' +
    (viewer.role === 'staff' ? '<div class="card row no-print"><label>Volunteer profile<select id="profile-picker">' +
    state.volunteers.map(item => option(item.id, item.name, selected)).join('') + '</select></label>' +
    button('Create profile', 'select-profile', { 'volunteer-id': 'new' }, true) + '</div>' : '') + offered +
    more('Edit your profile', profileForm) + '<h2>Open opportunities</h2><div class="card-list no-print">' +
    (opportunities.map(item => item.html).join('') || '<p>No open shifts.</p>') + '</div><section class="card"><h2>Verified service hours</h2><p>' +
    esc(volunteer.name) + ' · <strong>' + serviceTime(verified.reduce((sum, s) => sum + (s.minutes ?? 0), 0)) + '</strong></p>' +
    '<ul>' + (verified.map(s => '<li>' + esc(shift(s.shiftId).event) + ' · ' + esc(shift(s.shiftId).date) + ' · ' + serviceTime(s.minutes) + '</li>').join('') ||
      '<li>No verified service hours yet.</li>') + '</ul>' + button('Print service record', 'print', {}, true) + '</section>'
}

function reportRows() {
  return state.shifts.filter(item =>
    (!reportFilters.event || item.event === reportFilters.event) &&
    (!reportFilters.role || item.role === reportFilters.role) &&
    (!reportFilters.from || item.date >= reportFilters.from) &&
    (!reportFilters.through || item.date <= reportFilters.through))
    .map(item => {
      const entries = roster(item.id)
      const attended = entries.filter(s => s.status === 'attended')
      return {
        date: item.date, event: item.event, role: item.role, capacity: item.capacity,
        staffed: filled(item.id), attended: attended.length,
        noShows: entries.filter(s => s.status === 'no-show').length,
        minutes: attended.reduce((sum, s) => sum + (s.minutes ?? 0), 0),
      }
    }).sort((a, b) => a.date.localeCompare(b.date))
}

const columns = ['Date', 'Event', 'Role', 'Required', 'Staffed', 'Attended', 'No-shows', 'Verified hours']
const values = row => [row.date, row.event, row.role, row.capacity, row.staffed, row.attended, row.noShows, hours(row.minutes)]
function reports() {
  const rows = reportRows()
  const total = key => rows.reduce((sum, row) => sum + row[key], 0)
  const capacity = total('capacity')
  const options = (key, label) => option('', label) + [...new Set(state.shifts.map(item => item[key]))].sort()
    .map(item => option(item, item, reportFilters[key])).join('')
  return header('Coordinator workspace', 'Impact reports', 'Review staffing and participation by event, role, and date.') +
    '<form data-form="filters" class="card"><div class="fields"><label>Event<select name="event">' + options('event', 'All events') +
    '</select></label><label>Role<select name="role">' + options('role', 'All roles') + '</select></label>' +
    input('From', 'from', 'date', reportFilters.from, false) + input('Through', 'through', 'date', reportFilters.through, false) +
    '</div><div class="row"><button>Apply filters</button>' + button('Clear filters', 'clear', {}, true) + '</div></form>' +
    '<div class="stats">' + stat(capacity ? Math.round(total('staffed') / capacity * 100) + '%' : '—', 'Fill rate') +
    stat(total('attended'), 'Attended') + stat(total('noShows'), 'No-shows') + stat(hours(total('minutes')), 'Verified hours') + '</div>' +
    '<section class="card"><h2>Shift summary</h2><p class="muted">Fill rate counts scheduled spots. Attendance counts verified visits.</p>' +
    '<div class="row">' + button('Export CSV', 'export', {}, true) + button('Print report', 'print', {}, true) + '</div>' +
    '<div class="table-wrap"><table aria-label="Shift summary"><thead><tr>' + columns.map(label => '<th scope="col">' + label + '</th>').join('') +
    '</tr></thead><tbody>' + (rows.map(row => '<tr>' + values(row).map(value => '<td>' + esc(value) + '</td>').join('') + '</tr>').join('') ||
      '<tr><td colspan="8">No shifts match these filters.</td></tr>') + '</tbody></table></div></section>'
}

const guides = [
  ['Where can I see my verified service hours?', 'Open Volunteer portal and scroll to Verified service hours. Select Print service record for a printable copy.', 'Volunteer portal', '#volunteers', 'hours service record verified print total'],
  ['How do I publish or edit a shift?', 'Open Manage opportunities. Enter the event, role, date, times and staffing target, then select Publish shift. To change a shift, expand it under Existing shifts and choose Save shift.', 'Manage opportunities', '#opportunities', 'publish create post add edit change opportunity opportunities event shift capacity'],
  ['How can I cover a cancellation?', 'Find the open role on Schedule. If Recover Coverage offers a plan, select Send recovery offers. Each volunteer accepts in the Volunteer portal. The roster updates after everyone accepts.', 'Schedule', '#schedule', 'recover recovery cover cancellation cancel replacement standby gap short staffed offer'],
  ['Can I try a schedule change first?', 'In Coverage preview, choose a shift and a scenario, then select Preview scenario. You can see the projected staffing and any suggested replacements before editing the schedule.', 'Coverage preview', '#preview', 'preview simulate what if forecast scenario'],
  ['How do I sign up or join a waitlist?', 'In Volunteer portal, browse Open opportunities under the profile you want to use. Register for an eligible shift or join its waitlist if it is full. Check the shift card for training, timing or availability conflicts.', 'Volunteer portal', '#volunteers', 'register signup sign up waitlist full eligible join overlap'],
  ['Where do I edit a volunteer profile?', 'In Volunteer portal, expand Edit your profile. Update the name, email, training, interests, availability or willingness to switch roles, then save.', 'Volunteer portal', '#volunteers', 'profile volunteer email skills availability interests flexible training'],
  ['How do I record attendance and hours?', 'Open Attendance and find the completed shift. Select the attendance status and enter the verified minutes for someone who attended. The saved hours appear in Impact reports and on the volunteer’s service record.', 'Attendance', '#attendance', 'attendance attended minutes record hours service no show'],
  ['How do I export an impact report?', 'In Impact reports, filter by event, role or date and select Apply filters. Use Export CSV for the displayed rows or Print report for a printable copy.', 'Impact reports', '#reports', 'impact report reports export csv print data filter fill rate'],
  ['How do I change my organization’s name?', 'Open Organization setup, enter the name and select Save organization. The sidebar shows the saved name across the app.', 'Organization setup', '#organization', 'organization facility rename name branding setup']
]
const words = text => text.toLowerCase().match(/[a-z0-9]+/g) || []
const stopWords = new Set(words('a an the how do does i my me our is it what can to for of on and in with where are you your please tell someone could would'))
function availableGuides() { return viewer?.role === 'volunteer' ? guides.filter(guide => guide[3] === '#volunteers') : guides }
function matches(query) {
  const tokens = [...new Set(words(query).filter(word => !stopWords.has(word)))]
  return availableGuides().map(guide => {
    const keywords = new Set(words(guide[4]))
    const title = new Set(words(guide[0]))
    const score = tokens.reduce((sum, word) => sum + (keywords.has(word) ? 3 : title.has(word) ? 1 : 0), 0)
    return { guide, score }
  }).filter(item => item.score).sort((a,b) => b.score - a.score)
}
function faqItems(query) {
  const found = query.trim() ? matches(query).map(item => item.guide) : availableGuides()
  return found.map(([question, answer, label, route]) => more(question, '<p>' + answer + '</p><a href="' + route + '">' + label + '</a>')).join('') || '<p>No matching questions. Try “waitlist” or “hours”.</p>'
}
function faqs() {
  return header('ShiftRelay guide', 'FAQs', 'Find an answer and jump directly to the screen you need.') +
    '<label>Search FAQs<input id="faq-search" type="search" placeholder="Try waitlist or hours"></label><div id="faq-results">' + faqItems('') + '</div>'
}
screen.addEventListener('input', event => {
  if (event.target.id === 'faq-search') document.querySelector('#faq-results').innerHTML = faqItems(event.target.value)
})
const pages = { '#organization': organization, '#opportunities': opportunities, '#preview': preview, '#attendance': attendance, '#schedule': schedule, '#volunteers': profiles, '#reports': reports, '#faqs': faqs, '#help': faqs }
let activePage = '#schedule'
function render() {
  if (!state) return
  const personal = viewer.role === 'volunteer'
  const allowed = route => !personal || ['#volunteers','#faqs','#help'].includes(route)
  const candidate = allowed(location.hash) ? location.hash : '#volunteers'
  if (personal && !allowed(activePage)) activePage = '#volunteers'
  document.querySelector('.brand').href = personal ? '#volunteers' : '#schedule'
  document.querySelector('[data-action=reset]').hidden = personal
  document.querySelector('#account-name').textContent = viewer.name
  if (Object.hasOwn(pages, candidate)) activePage = candidate
  document.querySelector('.org').textContent = state.organization || 'Volunteer workspace'
  screen.innerHTML = pages[activePage]()
  document.querySelectorAll('nav a').forEach(link => {
    link.hidden = !allowed(link.hash)
    if (link.hash === activePage) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  })
}
function message(value, error = false) {
  notice.textContent = value
  notice.classList.toggle('error', error)
}
async function request(path, init) {
  const response = await fetch(path, init)
  const payload = await response.json()
  if (response.status === 401) location.replace('/')
  if (!response.ok) throw Error(payload.error)
  return payload
}
async function refresh() {
  const payload = await request('/api/state')
  viewer = payload.viewer
  totals = payload.totals
  if (viewer.role === 'volunteer') selected = viewer.volunteerId
  if (viewer.role === 'volunteer') document.querySelector('#chat-log p').textContent = 'Ask about your profile, waitlists or signing up for a shift.'
  state = payload.state
  plans = payload.plans
}
async function mutate(action, data) {
  if (busy || !state) return
  busy = true
  try {
    await request('/api/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, action, revision: state.revision }),
    })
    await refresh()
    if (action === 'profile' && selected === 'new') selected = state.volunteers.at(-1).id
    if (action === 'reset') {
      selected = 'maya'
      reportFilters = {}
      activePage = '#schedule'
      location.hash = 'schedule'
    }
    render()
    document.querySelector('h1')?.setAttribute('tabindex', '-1')
    document.querySelector('h1')?.focus()
    message({
      cancel: 'Registration canceled.',
      offer: 'Recovery offers sent. Accept them in the volunteer portal.',
      confirm: state.offer ? 'You accepted the offer.' : 'Everyone accepted. The schedule was updated.',
      signup: 'Registration updated. Check the shift card for your status.',
      attendance: 'Attendance saved.',
      publish: 'Opportunity published.',
      profile: 'Profile saved.',
      reset: 'Demo reset.',
      decline: 'Offer declined. The schedule is unchanged.',
      withdraw: 'Recovery offers withdrawn.',
    }[action] ?? 'Saved.')
  } catch (error) {
    if (error.message.includes('out of date')) {
      try { await refresh(); render() } catch { /* original message remains actionable */ }
    }
    message(error.message, true)
  } finally {
    busy = false
  }
}
function exportCsv() {
  const quote = cell => {
    const value = String(cell)
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const contents = [columns, ...reportRows().map(row => [...values(row).slice(0, -1), Number((row.minutes / 60).toFixed(2))])]
    .map(row => row.map(quote).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'shiftrelay-impact.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
document.addEventListener('click', event => {
  const control = event.target.closest('button[data-action]')
  if (!control) return
  const { action, ...data } = control.dataset
  if (action === 'select-profile') {
    selected = data.volunteerId
    render()
  } else if (action === 'clear') {
    reportFilters = {}
    render()
  } else if (action === 'export') exportCsv()
  else if (action === 'print') window.print()
  else if (action !== 'reset' || window.confirm('Reset the sample schedule and all local demo edits?')) mutate(action, data)
})
screen.addEventListener('change', event => {
  if (event.target.id === 'profile-picker') {
    selected = event.target.value
    render()
    document.querySelector('#profile-picker')?.focus()
  }
  if (event.target.name === 'shift' && event.target.form.dataset.form === 'preview') {
    event.target.form.elements.person.innerHTML = previewChoices(event.target.value)
    document.querySelector('#preview').textContent = ''
  }
})
screen.addEventListener('submit', async event => {
  const form = event.target
  const action = form.dataset.form
  if (!action) return
  event.preventDefault()
  const fields = Object.fromEntries(new FormData(form))
  if (action === 'filters') {
    if (fields.from && fields.through && fields.from > fields.through) return message('The end date must be on or after the start date.', true)
    reportFilters = fields
    render()
    message('Report filters applied.')
  } else if (action === 'preview') {
    const destination = document.querySelector('#preview')
    try {
      const result = await request('/api/preview?' + new URLSearchParams(fields))
      destination.innerHTML = '<p><strong>Coverage ' + result.before.covered + '/' + result.before.required + ' → ' +
        result.after.covered + '/' + result.after.required + '</strong></p>' +
        (result.moves.length ? '<p>Possible recovery plan</p>' + moveList(result.moves) : '<p>No replacement plan found.</p>')
    } catch (error) {
      destination.textContent = error.message
    }
  } else {
    if (action === 'profile') fields.flexible = fields.flexible === 'on'
    mutate(action, fields)
  }
})
window.addEventListener('hashchange', () => {
  if (location.hash === '#main') return
  message('')
  render()
  screen.querySelector('h1')?.setAttribute('tabindex', '-1')
  screen.querySelector('h1')?.focus()
})
try {
  await refresh()
  render()
} catch (error) {
  message('ShiftRelay could not load. Restart the local server and refresh the page.', true)
}

const widget = document.querySelector('#assistant-widget')
const panel = document.querySelector('#chat-panel')
const opener = document.querySelector('#open-chat')
const handle = document.querySelector('#move-chat')
const questionInput = document.querySelector('#chat-input')
let position
try { position = JSON.parse(localStorage.getItem('shiftrelay-chat-position')) } catch {}
function place(x, y) {
  const inset = 8
  const left = Math.max(inset, Math.min(x, innerWidth - widget.offsetWidth - inset))
  const top = Math.max(inset, Math.min(y, innerHeight - widget.offsetHeight - inset))
  Object.assign(widget.style, {left: left + 'px', top: top + 'px', right:'auto', bottom:'auto'})
}
function fit() {
  if (Number.isFinite(position?.right) && Number.isFinite(position?.bottom)) {
    place(innerWidth - widget.offsetWidth - position.right, innerHeight - widget.offsetHeight - position.bottom)
  }
}
function remember() {
  const box = widget.getBoundingClientRect()
  position = {right:innerWidth - box.right, bottom:innerHeight - box.bottom}
  try { localStorage.setItem('shiftrelay-chat-position', JSON.stringify(position)) } catch {}
}
fit()
window.addEventListener('resize', fit)
function toggleChat(open) {
  panel.hidden = !open
  opener.setAttribute('aria-expanded', String(open))
  fit()
  ;(open ? questionInput : opener).focus()
}
opener.onclick = () => toggleChat(panel.hidden)
document.querySelector('#close-chat').onclick = () => toggleChat(false)
widget.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !panel.hidden) toggleChat(false)
})
let drag
handle.onpointerdown = event => {
  const box = widget.getBoundingClientRect()
  drag = [event.clientX - box.left, event.clientY - box.top]
  handle.setPointerCapture(event.pointerId)
}
handle.onpointermove = event => { if (drag) place(event.clientX - drag[0], event.clientY - drag[1]) }
handle.onlostpointercapture = () => { drag = null; remember() }
handle.onkeydown = event => {
  const delta = {ArrowUp:[0,-24], ArrowDown:[0,24], ArrowLeft:[-24,0], ArrowRight:[24,0]}[event.key]
  if (!delta) return
  event.preventDefault()
  const box = widget.getBoundingClientRect()
  place(box.left + delta[0], box.top + delta[1])
  remember()
}
document.querySelector('#chat-form').onsubmit = event => {
  event.preventDefault()
  const query = questionInput.value.trim()
  if (!query) return
  const log = document.querySelector('#chat-log')
  const user = document.createElement('p')
  user.className = 'chat-question'
  user.textContent = query
  const reply = document.createElement('p')
  const result = matches(query)[0]?.guide
  reply.textContent = result ? result[1] : viewer.role === 'volunteer'
    ? 'Try asking about your profile, waitlists, or verified service hours.'
    : 'Try asking about shifts, waitlists, attendance, or reports.'
  const link = document.createElement('a')
  link.href = result?.[3] || '#faqs'
  link.textContent = result?.[2] || 'Browse FAQs'
  link.onclick = () => toggleChat(false)
  reply.append(document.createElement('br'),link)
  log.append(user, reply)
  questionInput.value = ''
  log.scrollTop = log.scrollHeight
  questionInput.focus()
}

document.querySelector('#logout').onclick = async () => { await request('/api/logout',{method:'POST'}); location.replace('/') }
