// Only templates can produce markup. All file and API fields become plain text.
class Markup {
  constructor(value) { this.value = value }
}
function escape(value) {
  if (value instanceof Markup) return value.value
  if (Array.isArray(value)) return value.map(escape).join('')
  return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}
function html(parts, ...args) {
  return new Markup(parts.reduce((out, part, i) => out + part + escape(args[i]), ''))
}

const root = document.querySelector('#workspace')
const samples = {
  ordinary: ['Ordinary', 'Two exact matches'],
  contested: ['Contested', 'Competing claims and a difference'],
  repeated: ['Repeated', 'One claim submitted twice']
}
const cases = [newCase(), newCase()]
let current = 0
function newCase() {
  return { draft:'', name:'', busy:false, error:'', view:null, editing:true, selected:null }
}

async function request(path, data) {
  const res = await fetch(path, data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Request failed. Check the local server.')
  return json
}

function show(active, message = '') {
  if (active !== cases[current]) return
  document.querySelector('#message').textContent = message
  document.querySelectorAll('[data-slot]').forEach(button =>
    button.setAttribute('aria-pressed', String(Number(button.dataset.slot) === current)))
  root.innerHTML = html`
    <div class="stack">
      ${active.error ? html`<div role="alert" class="error" tabindex="-1">${active.error}</div>` : ''}
      ${active.editing ? editor(active) : results(active)}
    </div>`.value
  root.setAttribute('aria-busy', String(active.busy))
  root.querySelectorAll('button,textarea,input').forEach(el => { el.disabled = active.busy })
  if (active.error && !active.busy) root.querySelector('.error').focus()
}

async function run(active, work, pending = 'Loading…') {
  if (active.busy) return
  active.busy = true
  active.error = ''
  show(active, pending)
  try { await work() }
  catch (error) { active.error = error.message }
  finally { active.busy = false; show(active) }
}

document.querySelectorAll('[data-slot]').forEach(btn => {
  btn.addEventListener('click', () => {
    current = Number(btn.dataset.slot)
    show(cases[current])
  })
})
