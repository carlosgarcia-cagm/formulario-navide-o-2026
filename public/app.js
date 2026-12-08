import { isValidPhone, maskPhone, PHONE_ERROR, toLocalPhone } from './phone.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const api = async (path, opts = {}) => {
  const res = await fetch(path, opts);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  return { ok: res.ok, status: res.status, data };
};
const view = $('#view');
const dialog = $('#confirm-dialog');
let config;

const slugify = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
const aliasFromName = (name) => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return p.length ? slugify(p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0]) : '';
};
const fmtDate = (iso) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Guayaquil' }).format(new Date(iso));
const optionsHtml = (list, selected) =>
  `<option value="">Selecciona una opción</option>` +
  list.map((o) => `<option value="${esc(o.id)}"${o.id === selected ? ' selected' : ''}>${esc(o.label)}${o.detail ? ` — ${esc(o.detail)}` : ''}</option>`).join('');

async function loadConfig() {
  config = (await api('/api/config')).data;
  return config;
}

function fichaUrl(alias, token) {
  return `${location.origin}/#/ficha/${alias}?k=${token}`;
}

/* ---------- Formulario (crear y editar) ---------- */
function formHtml(g = {}) {
  const c = config;
  const channel = g.channel || 'email';
  return `
  <form id="guest-form" novalidate>
    <fieldset>
      <legend>Datos</legend>
      <label for="fullName">Nombre y apellido</label>
      <input id="fullName" name="fullName" autocomplete="name" value="${esc(g.fullName)}" required>
      <div class="error" data-err="fullName"></div>
      <label for="alias">Alias para tu enlace</label>
      <input id="alias" name="alias" placeholder="nombre-apellido" value="${esc(g.alias)}" ${g.alias ? 'readonly' : 'required'}>
      <div class="error" data-err="alias"></div>
      <label for="channel">Enviar mi enlace por</label>
      <select id="channel" name="channel" required>${c.channels.map((o) => `<option value="${o.id}"${o.id === channel ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
      <div id="email-wrap"><label for="email">Tu correo</label><input id="email" name="email" type="email" autocomplete="email" value="${esc(g.email)}"><div class="error" data-err="email"></div></div>
      <div id="phone-wrap"><label for="phone">Tu celular</label><input id="phone" name="phone" type="tel" inputmode="numeric" maxlength="12" placeholder="09XXXXXXXX" autocomplete="tel" value="${esc(maskPhone(g.phone))}"><div class="error" data-err="phone"></div></div>
    </fieldset>
    <fieldset>
      <legend>Votación global</legend>
      <p class="hint">La proteína y el postre más votados serán para todos.</p>
      <label for="proteinVote">Proteína</label>
      <select id="proteinVote" name="proteinVote" required>${optionsHtml(c.proteins, g.proteinVote)}</select>
      <div class="error" data-err="proteinVote"></div>
      <label for="dessertVote">Postre</label>
      <select id="dessertVote" name="dessertVote" required>${optionsHtml(c.desserts, g.dessertVote)}</select>
      <div class="error" data-err="dessertVote"></div>
    </fieldset>
    <fieldset>
      <legend>Votación individual</legend>
      <p class="hint">Elige tus propias guarniciones.</p>
      <label for="rice">Tu arroz</label>
      <select id="rice" name="rice" required>${optionsHtml(c.rices, g.rice)}</select>
      <div class="error" data-err="rice"></div>
      <label for="salad">Tu ensalada</label>
      <select id="salad" name="salad" required>${optionsHtml(c.salads, g.salad)}</select>
      <div class="error" data-err="salad"></div>
    </fieldset>
    <div class="form-error" id="form-error" role="alert"></div>
    <div class="actions"><button class="btn" type="submit">${g.alias ? 'Guardar cambios' : 'Confirmar asistencia'}</button></div>
  </form>`;
}

const NAME_ERROR = 'Ingresa tu nombre y apellido.';
const ALIAS_ERROR = 'El alias debe tener entre 3 y 40 caracteres (letras, números y guiones).';
const EMAIL_ERROR = 'Ingresa un correo válido.';
const CHANNEL_ERROR = 'Elige cómo recibir tu enlace.';
const REQUIRED_ERRORS = {
  proteinVote: 'Vota por una proteína.',
  dessertVote: 'Vota por un postre.',
  rice: 'Elige tu arroz.',
  salad: 'Elige tu ensalada.',
};

// Mismas reglas y textos que parseGuest en src/validation.ts (el servidor sigue siendo la fuente de verdad).
function validateGuest(form, editing) {
  const errors = {};
  const fullName = form.fullName.value.trim().replace(/\s+/g, ' ');
  if (fullName.length < 3 || fullName.length > 80 || fullName.split(' ').length < 2) errors.fullName = NAME_ERROR;
  if (!editing) {
    const alias = slugify(form.alias.value.trim());
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(alias) || alias.length < 3 || alias.length > 40) errors.alias = ALIAS_ERROR;
  }
  const channel = form.channel.value;
  if (!config.channels.some((c) => c.id === channel)) errors.channel = CHANNEL_ERROR;
  if (channel === 'email') {
    const email = form.email.value.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) errors.email = EMAIL_ERROR;
  } else if (channel === 'whatsapp' && !isValidPhone(form.phone.value)) {
    errors.phone = PHONE_ERROR;
  }
  const lists = { proteinVote: config.proteins, dessertVote: config.desserts, rice: config.rices, salad: config.salads };
  for (const [k, msg] of Object.entries(REQUIRED_ERRORS)) {
    if (!lists[k].some((o) => o.id === form[k].value)) errors[k] = msg;
  }
  return errors;
}

function setFieldError(form, name, msg) {
  const node = $(`[data-err="${name}"]`, form);
  if (node) node.textContent = msg;
  const field = form.elements[name];
  if (field?.setAttribute) field.setAttribute('aria-invalid', msg ? 'true' : 'false');
}

// Muestra los errores bajo cada campo y enfoca el primero (en orden de pantalla).
function showErrors(form, errors) {
  let first = null;
  for (const node of form.querySelectorAll('[data-err]')) {
    const name = node.dataset.err;
    setFieldError(form, name, errors[name] || '');
    if (errors[name] && !first) first = form.elements[name];
  }
  if (first) {
    first.focus();
    first.scrollIntoView({ block: 'center' });
  }
}

function wireForm(root, { editing, token, onSaved }) {
  const form = $('#guest-form', root);
  const sync = () => {
    const ch = form.channel.value;
    const isEmail = ch === 'email';
    const isWhatsapp = ch === 'whatsapp';
    $('#email-wrap', form).hidden = !isEmail;
    $('#phone-wrap', form).hidden = !isWhatsapp;
    // Solo los campos visibles son obligatorios; los ocultos no bloquean el envío.
    form.email.required = isEmail;
    form.phone.required = isWhatsapp;
  };
  form.channel.addEventListener('change', sync);
  sync();

  // Máscara del celular: solo dígitos, grupos 3-3-4, +593 convertido a 09.
  const phone = form.phone;
  const checkPhone = () => {
    const digits = phone.value.replace(/\D/g, '');
    const shown = phone.getAttribute('aria-invalid') === 'true';
    if (digits.length >= 10 || shown) setFieldError(form, 'phone', isValidPhone(phone.value) ? '' : PHONE_ERROR);
  };
  phone.addEventListener('input', () => {
    const masked = maskPhone(phone.value);
    if (phone.value !== masked) phone.value = masked;
    checkPhone();
  });
  phone.addEventListener('paste', (ev) => {
    ev.preventDefault();
    const text = ev.clipboardData?.getData('text') ?? '';
    const start = phone.selectionStart ?? phone.value.length;
    const end = phone.selectionEnd ?? start;
    phone.value = maskPhone(phone.value.slice(0, start) + text + phone.value.slice(end));
    checkPhone();
  });
  phone.addEventListener('blur', () => {
    if (phone.value.trim()) setFieldError(form, 'phone', isValidPhone(phone.value) ? '' : PHONE_ERROR);
  });

  let aliasTouched = false;
  form.alias.addEventListener('input', () => { aliasTouched = true; });
  form.fullName.addEventListener('input', () => {
    if (!editing && !aliasTouched) form.alias.value = aliasFromName(form.fullName.value);
  });
  // Al corregir un campo, su error desaparece (el celular tiene su propia validación en vivo).
  form.addEventListener('input', (ev) => {
    if (ev.target.name && ev.target.name !== 'phone') setFieldError(form, ev.target.name, '');
  });
  form.addEventListener('change', (ev) => {
    if (ev.target.name && ev.target.name !== 'phone') setFieldError(form, ev.target.name, '');
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    form.querySelectorAll('[data-err]').forEach((n) => setFieldError(form, n.dataset.err, ''));
    $('#form-error', form).textContent = '';
    const errors = validateGuest(form, editing);
    if (Object.keys(errors).length > 0) return showErrors(form, errors);
    const body = Object.fromEntries(new FormData(form));
    if (body.channel === 'whatsapp') body.phone = toLocalPhone(body.phone);
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    const url = editing ? `/api/guests/${body.alias}?k=${encodeURIComponent(token)}` : '/api/guests';
    const res = await api(url, { method: editing ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    btn.disabled = false;
    if (res.ok) return onSaved(res.data, body);
    const errs = res.data?.errors;
    if (errs) showErrors(form, errs);
    else $('#form-error', form).textContent = res.data?.message || 'No pudimos guardar. Intenta de nuevo.';
  });
}

function openConfirm() {
  const body = $('#confirm-body');
  body.innerHTML = formHtml();
  wireForm(body, {
    editing: false,
    onSaved: ({ alias, token }) => {
      const link = fichaUrl(alias, token);
      body.innerHTML = `<h3>¡Listo, estás confirmado!</h3>
        <p>Guarda tu enlace personal. Con él puedes ver y cambiar tu ficha hasta el cierre.</p>
        <div class="link-box" id="my-link">${esc(link)}</div>
        <div class="actions"><button class="btn" id="copy-link">Copiar enlace</button><a class="btn secondary" href="#/resultados" id="go-results">Ver resultados</a></div>`;
      $('#copy-link').onclick = () => navigator.clipboard?.writeText(link).then(() => ($('#copy-link').textContent = 'Copiado'));
      $('#go-results').onclick = () => dialog.close();
      localStorage.setItem('ficha', `${alias}?k=${token}`);
      render();
    },
  });
  dialog.showModal();
}
$('#close-dialog').onclick = () => dialog.close();

/* ---------- Vistas ---------- */
function countdownHtml() {
  return `<div class="countdown" id="countdown"><div><b data-u="d">-</b><small>días</small></div><div><b data-u="h">-</b><small>horas</small></div><div><b data-u="m">-</b><small>min</small></div><div><b data-u="s">-</b><small>seg</small></div></div>`;
}
let timer;
function startCountdown() {
  clearInterval(timer);
  const el = $('#countdown');
  if (!el) return;
  const target = new Date(config.event.closesAt).getTime();
  const tick = () => {
    const left = Math.max(0, target - Date.now());
    const v = { d: Math.floor(left / 864e5), h: Math.floor(left / 36e5) % 24, m: Math.floor(left / 6e4) % 60, s: Math.floor(left / 1e3) % 60 };
    for (const [k, n] of Object.entries(v)) $(`[data-u="${k}"]`, el).textContent = n;
  };
  tick();
  timer = setInterval(tick, 1000);
}

async function renderHome() {
  await loadConfig();
  const { confirmed, event, available, closed } = config;
  const pct = Math.round((confirmed / event.capacity) * 1000) / 10;
  view.innerHTML = `
    <p class="eyebrow">Diciembre · ${esc(event.city)}</p>
    <h1>Una noche para recordar juntos.</h1>
    <p class="lead">Una buena mesa, los amigos de siempre y una Navidad que se disfruta sin apuros.</p>
    <div class="actions">
      <button class="btn" id="open-confirm" ${closed || available === 0 ? 'disabled' : ''}>Confirmar asistencia</button>
      <a class="btn secondary" href="#/resultados">Ver menú y resultados</a>
    </div>
    ${closed ? '<p class="form-error">Las confirmaciones ya cerraron.</p>' : available === 0 ? '<p class="form-error">Ya no quedan cupos.</p>' : ''}
    <div class="card">
      <div class="big">${confirmed} de ${event.capacity}</div>
      <div class="meter"><i style="width:${pct}%"></i></div>
      <div>${String(pct).replace('.', ',')} % confirmado · ${available} cupos disponibles</div>
    </div>
    <div class="card">
      <b>Cierre de votaciones</b><div>${esc(fmtDate(event.closesAt))} (hora de Ecuador)</div>
      ${closed ? '' : countdownHtml()}
    </div>
    <p class="eyebrow">El plan, en pocas palabras</p>
    <h2>Una mesa, muchas decisiones.</h2>
    <p class="lead">Cada invitado elige sus guarniciones. El postre ganador será para todos.</p>
    <p class="eyebrow">¿Te sumas?</p>
    <h2>Confirma y elige en un solo paso.</h2>
    <p class="lead">La proteína y el postre se deciden por votación grupal y cada persona elige sus guarniciones.</p>`;
  $('#open-confirm')?.addEventListener('click', openConfirm);
  startCountdown();
}

function bars(title, list, total) {
  return `<div class="card"><h3>${esc(title)}</h3>${list.map((o, i) => `
    <div class="bar-row"><div class="top"><span class="${i === 0 && o.votes ? 'badge-win' : ''}">${esc(o.label)}</span><span>${o.votes}</span></div>
    <div class="meter"><i style="width:${total ? (o.votes / total) * 100 : 0}%"></i></div></div>`).join('')}</div>`;
}

async function renderResults() {
  const { data: r } = await api('/api/results');
  const win = (w) => (w ? `<b>${esc(w.label)}</b>` : '<i>Aún sin votos</i>');
  view.innerHTML = `
    <h2>Resultados</h2>
    <div class="card"><div class="big">${r.confirmed} de ${r.capacity}</div>
      <div>${r.confirmed ? 'confirmados' : 'Todavía no hay confirmados.'}</div></div>
    <div class="card"><h3>Ganadores para todos</h3><p>Proteína: ${win(r.winners.protein)}</p><p>Postre: ${win(r.winners.dessert)}</p>
      <small>${r.closed ? 'Votación cerrada.' : 'Resultado parcial: puede cambiar hasta el cierre.'}</small></div>
    ${bars('Votación de proteína', r.proteins, r.confirmed)}
    ${bars('Votación de postre', r.desserts, r.confirmed)}
    ${bars('Arroces elegidos', r.rices, r.confirmed)}
    ${bars('Ensaladas elegidas', r.salads, r.confirmed)}`;
}

async function renderFicha(rest) {
  await loadConfig();
  const [alias, query = ''] = (rest || '').split('?');
  const token = new URLSearchParams(query).get('k');
  if (alias && token) {
    const res = await api(`/api/guests/${alias}?k=${encodeURIComponent(token)}`);
    if (res.ok) {
      const { guest, closed } = res.data;
      view.innerHTML = `<h2>Mi ficha</h2><p class="lead">${closed ? 'Las confirmaciones ya cerraron; solo puedes consultar tu ficha.' : 'Puedes cambiar tus elecciones hasta el cierre.'}</p>${formHtml(guest)}<div class="card"><b>Tu enlace personal</b><div class="link-box">${esc(fichaUrl(alias, token))}</div></div>`;
      const form = $('#guest-form');
      if (closed) form.querySelectorAll('input,select,button').forEach((n) => (n.disabled = true));
      else wireForm(view, { editing: true, token, onSaved: () => { $('#form-error').textContent = ''; $('#form-error').style.color = 'var(--ink)'; $('#form-error').textContent = 'Cambios guardados.'; } });
      return;
    }
  }
  const saved = localStorage.getItem('ficha');
  view.innerHTML = `<h2>Mi ficha</h2><p class="lead">Abre el enlace personal que recibiste al confirmar, o pégalo aquí.</p>
    <label for="paste">Tu enlace</label><input id="paste" placeholder="https://…/#/ficha/nombre-apellido?k=…">
    <div class="actions"><button class="btn" id="go">Abrir mi ficha</button>${saved ? '<button class="btn secondary" id="last">Usar el último de este dispositivo</button>' : ''}</div>
    ${alias ? '<p class="form-error">No encontramos esa ficha. Revisa tu enlace.</p>' : ''}`;
  $('#go').onclick = () => { const m = $('#paste').value.match(/#\/ficha\/([^?]+\?k=[a-f0-9]+)/); if (m) location.hash = `#/ficha/${m[1]}`; };
  $('#last')?.addEventListener('click', () => (location.hash = `#/ficha/${saved}`));
}

async function renderAdmin() {
  const key = sessionStorage.getItem('adminKey');
  const login = (msg = '') => {
    view.innerHTML = `<h2>Administración</h2><p class="lead">Acceso privado de la cuenta organizadora.</p>
      <label for="key">Clave de administrador</label><input id="key" type="password" autocomplete="current-password">
      <div class="form-error">${msg}</div><div class="actions"><button class="btn" id="enter">Entrar</button></div>`;
    $('#enter').onclick = () => { sessionStorage.setItem('adminKey', $('#key').value); renderAdmin(); };
  };
  if (!key) return login();
  const res = await api('/api/admin/guests', { headers: { authorization: `Bearer ${key}` } });
  if (!res.ok) { sessionStorage.removeItem('adminKey'); return login('Clave incorrecta o no configurada.'); }
  const { guests, capacity } = res.data;
  const name = (list, id) => list.find((o) => o.id === id)?.label ?? id;
  view.innerHTML = `<h2>Administración</h2><p>${guests.length} de ${capacity} confirmados</p>
    <div class="actions"><button class="btn secondary" id="csv">Descargar CSV</button><button class="btn secondary" id="logout">Salir</button></div>
    <div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Contacto</th><th>Proteína</th><th>Postre</th><th>Arroz</th><th>Ensalada</th><th></th></tr></thead><tbody>
    ${guests.map((g) => `<tr><td>${esc(g.fullName)}<br><small>${esc(g.alias)}</small></td><td>${esc(g.email || g.phone)}</td><td>${esc(name(config.proteins, g.proteinVote))}</td><td>${esc(name(config.desserts, g.dessertVote))}</td><td>${esc(name(config.rices, g.rice))}</td><td>${esc(name(config.salads, g.salad))}</td><td><button class="btn secondary" data-del="${esc(g.alias)}">Borrar</button></td></tr>`).join('')}
    </tbody></table></div>`;
  $('#logout').onclick = () => { sessionStorage.removeItem('adminKey'); renderAdmin(); };
  $('#csv').onclick = async () => {
    const r = await fetch('/api/admin/export.csv', { headers: { authorization: `Bearer ${key}` } });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = 'invitados.csv';
    a.click();
  };
  view.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm(`¿Borrar a ${b.dataset.del}?`)) return;
    await api(`/api/admin/guests/${b.dataset.del}`, { method: 'DELETE', headers: { authorization: `Bearer ${key}` } });
    renderAdmin();
  }));
}

async function render() {
  clearInterval(timer);
  const hash = location.hash.replace(/^#\/?/, '');
  const [route, ...rest] = hash.split('/');
  const name = { resultados: 'results', ficha: 'ficha', admin: 'admin' }[route] || 'home';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
  window.scrollTo(0, 0);
  if (name === 'results') return renderResults();
  if (name === 'ficha') return renderFicha(rest.join('/'));
  if (name === 'admin') return renderAdmin();
  return renderHome();
}
addEventListener('hashchange', render);
render();
