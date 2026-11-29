const form = document.querySelector('#login')
const demos = {staff:['staff@example.test','RelayStaff24!'], volunteer:['volunteer@example.test','RelayVolunteer24!']}
document.querySelectorAll('[data-account]').forEach(button => {
  button.onclick = () => {
    const [email,password] = demos[button.dataset.account]
    form.elements.email.value = email
    form.elements.password.value = password
    document.querySelector('#feedback').textContent = 'Demo account selected. Choose Sign in to continue.'
    form.querySelector('button').focus()
  }
})
form.onsubmit = async event => {
  event.preventDefault()
  try {
    const response = await fetch('/api/login', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))})
    if (!response.ok) throw Error('Check your email and password and try again.')
    location.replace('/')
  } catch (error) { document.querySelector('#feedback').textContent = error.message }
}
