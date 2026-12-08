import { isValidPhone, maskPhone, PHONE_ERROR, toLocalPhone, toWhatsappNumber } from './phone.js';
import { aliasError, emailError, nameError, slugify } from './input-rules.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const api = async (path, opts = {}) => {
  const res = await fetch(path, opts);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  return { ok: res.ok, status: res.status, data };
};
const view = $('#view');
const dialog = $('#confirm-dialog');
const floatConfirm = $('#float-confirm');
let config;
let currentView = 'home';

const aliasFromName = (name) => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return p.length ? slugify(p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : p[0]) : '';
};
const fmtDate = (iso) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Guayaquil' }).format(new Date(iso));
const confirmadosLabel = (n) => (n === 1 ? '1 persona confirmada' : `${n} personas confirmadas`);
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

const closedNow = () => Date.now() >= new Date(config.event.closesAt).getTime();
const EMAIL_SUBJECT = 'Tu enlace para la Cena Navideña entre Amigos';
const isValidEmail = (v) => v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function shareMessage(fullName, link, closed) {
  const first = String(fullName ?? '').trim().split(/\s+/)[0] || '';
  const base = `Hola${first ? ` ${first}` : ''}, este es tu enlace personal para la Cena Navideña entre Amigos: ${link}. `;
  return closed
    ? `${base}Las confirmaciones ya cerraron; puedes consultar tu ficha con este enlace.`
    : `${base}Guárdalo: con él puedes ver y cambiar tu ficha hasta el cierre (jueves 10 de diciembre, 18:00).`;
}

// Botón de envío por el canal y contacto indicados. Vacío si el contacto falta o no es válido.
function sendLinksHtml(guest, link, closed) {
  const text = shareMessage(guest.fullName, link, closed);
  if (guest.channel === 'email') {
    const email = String(guest.email ?? '').trim().toLowerCase();
    if (!isValidEmail(email)) return '';
    const href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(EMAIL_SUBJECT)}&body=${encodeURIComponent(text)}`;
    return `<a class="btn secondary" href="${esc(href)}">Enviar por correo</a>`;
  }
  if (guest.channel === 'whatsapp') {
    const number = toWhatsappNumber(guest.phone);
    if (!number) return '';
    return `<a class="btn secondary" href="${esc(`https://wa.me/${number}?text=${encodeURIComponent(text)}`)}">Enviar por WhatsApp</a>`;
  }
  return '';
}

/* ---------- Formulario (crear y editar) ---------- */
function formHtml(g = {}, submit = g.alias ? 'Guardar cambios' : 'Confirmar asistencia') {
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
      <div id="email-wrap"><label for="email">Tu correo</label><input id="email" name="email" type="email" maxlength="120" autocomplete="email" value="${esc(g.email)}"><div class="error" data-err="email"></div></div>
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
      <legend>Selección individual</legend>
      <p class="hint">Elige tus propias guarniciones.</p>
      <label for="rice">Tu arroz</label>
      <select id="rice" name="rice" required>${optionsHtml(c.rices, g.rice)}</select>
      <div class="error" data-err="rice"></div>
      <label for="salad">Tu ensalada</label>
      <select id="salad" name="salad" required>${optionsHtml(c.salads, g.salad)}</select>
      <div class="error" data-err="salad"></div>
    </fieldset>
    <div class="form-error" id="form-error" role="alert"></div>
    <div class="actions"><button class="btn" type="submit">${esc(submit)}</button></div>
  </form>`;
}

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
  const fullName = nameError(form.fullName.value);
  if (fullName) errors.fullName = fullName;
  if (!editing) {
    const alias = aliasError(form.alias.value);
    if (alias) errors.alias = alias;
  }
  const channel = form.channel.value;
  if (!config.channels.some((c) => c.id === channel)) errors.channel = CHANNEL_ERROR;
  if (channel === 'email') {
    const email = emailError(form.email.value);
    if (email) errors.email = email;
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

function wireForm(root, { editing, token, inviter = null, onSaved }) {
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

  // Reglas de entrada (mismas que el servidor): al salir del campo se valida; si ya hay error, se revalida al escribir.
  const RULES = { fullName: nameError, alias: aliasError, email: emailError };
  const checkField = (name) => {
    const el = form.elements[name];
    if (!el || el.closest('[hidden]') || (name === 'alias' && editing)) return;
    setFieldError(form, name, RULES[name](el.value) || '');
  };
  const refreshIfShown = (name) => {
    if (form.elements[name]?.getAttribute('aria-invalid') === 'true') checkField(name);
  };
  for (const name of Object.keys(RULES)) {
    form[name].addEventListener('input', () => refreshIfShown(name));
    form[name].addEventListener('blur', () => {
      if (name === 'email') form.email.value = form.email.value.trim();
      checkField(name);
    });
  }

  let aliasTouched = false;
  form.alias.addEventListener('input', () => { aliasTouched = true; });
  form.fullName.addEventListener('input', () => {
    if (!editing && !aliasTouched) {
      form.alias.value = aliasFromName(form.fullName.value);
      refreshIfShown('alias');
    }
  });
  // Al corregir otro campo, su error desaparece (el celular tiene su propia validación en vivo).
  form.addEventListener('input', (ev) => {
    if (ev.target.name && ev.target.name !== 'phone' && !(ev.target.name in RULES)) setFieldError(form, ev.target.name, '');
  });
  form.addEventListener('change', (ev) => {
    if (ev.target.name && ev.target.name !== 'phone' && !(ev.target.name in RULES)) setFieldError(form, ev.target.name, '');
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
    // Alta: si hay invitador, la persona queda vinculada a quien la agrega (el servidor valida ese par).
    const url = editing
      ? `/api/guests/${body.alias}?k=${encodeURIComponent(token)}`
      : inviter
        ? `/api/guests?by=${encodeURIComponent(inviter.alias)}&k=${encodeURIComponent(inviter.token)}`
        : '/api/guests';
    const res = await api(url, { method: editing ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    btn.disabled = false;
    if (res.ok) return onSaved(res.data, body);
    const errs = res.data?.errors;
    if (errs) showErrors(form, errs);
    else $('#form-error', form).textContent = res.data?.message || 'No pudimos guardar. Intenta de nuevo.';
  });
}

/* ---------- Personas agregadas y diálogo de alta ---------- */
const chLabel = (id) => config.channels.find((c) => c.id === id)?.label ?? id;

// Ficha de una persona con su enlace, copiar y envío. La usan la pantalla de éxito y la lista de Mi ficha.
function personHtml(p, closed) {
  const link = fichaUrl(p.alias, p.token);
  const contact = p.channel === 'email' ? p.email : p.phone;
  return `
    <li class="registrado">
      <div><b>${esc(p.fullName)}</b> <small>${esc(p.alias)}</small></div>
      <div class="hint">${esc(chLabel(p.channel))}: ${esc(contact)} · Ya confirmada</div>
      <div class="link-box">${esc(link)}</div>
      <div class="send-links">${sendLinksHtml(p, link, closed)}</div>
      <div class="actions"><button class="btn secondary" data-copy-link="${esc(link)}">Copiar enlace</button></div>
    </li>`;
}
function wireCopy(root) {
  root.querySelectorAll('[data-copy-link]').forEach((b) => (b.onclick = () =>
    navigator.clipboard?.writeText(b.dataset.copyLink).then(() => (b.textContent = 'Copiado'))));
}

function setDialogTitle(text) {
  $('#confirm-dialog h2').textContent = text;
}

// Pantalla de éxito: solo la persona recién creada, con su enlace y su envío.
// "inviter" es quien la agrega; "Agregar otra persona" vuelve a usarlo como invitador.
function showSuccess(person, inviter) {
  const body = $('#confirm-body');
  const self = person.alias === inviter.alias;
  const first = String(person.fullName).trim().split(/\s+/)[0];
  setDialogTitle(self ? 'Confirmar asistencia' : 'Agregar a alguien');
  body.innerHTML = self
    ? `<h3>¡Listo, estás confirmado!</h3>
    <p>Tu enlace personal te permite ver y cambiar tu ficha hasta el cierre. Las personas que agregues aparecerán en Mi ficha.</p>`
    : `<h3>¡Listo, agregaste a ${esc(first)}!</h3>
    <p>Envíale su enlace personal. Con él puede ver y cambiar su ficha hasta el cierre.</p>`;
  body.innerHTML += `
    <ul class="registrados">${personHtml(person, closedNow())}</ul>
    <p class="hint">Cada enlace es personal. Envíalo a su persona y no lo compartas con otros.</p>
    <div class="actions"><button class="btn" id="add-person">Agregar otra persona</button><a class="btn secondary" href="#/resultados" id="go-results">Ver resultados</a></div>`;
  wireCopy(body);
  $('#add-person').onclick = () => showForm(inviter);
  $('#go-results').onclick = () => dialog.close();
}

// Alta en el diálogo. Sin invitador es la confirmación desde la portada; con invitador, la persona queda bajo quien la agrega.
function showForm(inviter = null) {
  const body = $('#confirm-body');
  setDialogTitle(inviter ? 'Agregar a alguien' : 'Confirmar asistencia');
  body.innerHTML = formHtml({}, inviter ? 'Agregar persona' : undefined);
  wireForm(body, {
    editing: false,
    inviter,
    onSaved: ({ alias, token }, sent) => {
      const person = { alias, token, fullName: sent.fullName, channel: sent.channel, email: sent.email, phone: sent.phone };
      if (inviter) {
        // La lista de Mi ficha se vuelve a leer del servidor al cerrar el diálogo.
        listaDesactualizada = true;
        return showSuccess(person, inviter);
      }
      localStorage.setItem('ficha', `${alias}?k=${token}`);
      showSuccess(person, person);
      render();
    },
  });
}

function openConfirm() {
  showForm();
  dialog.showModal();
  syncFloatConfirm();
}
// Desde Mi ficha: agrega a alguien bajo la persona cuya ficha está abierta.
function openInvite(inviter) {
  showForm(inviter);
  dialog.showModal();
  syncFloatConfirm();
}
// El flotante solo se ve en la portada y mientras el diálogo está cerrado.
function syncFloatConfirm() {
  floatConfirm.hidden = currentView !== 'home' || dialog.open;
}
let listaDesactualizada = false;
dialog.addEventListener('close', () => {
  syncFloatConfirm();
  if (listaDesactualizada) {
    listaDesactualizada = false;
    if (currentView === 'ficha') render();
  }
});
floatConfirm.addEventListener('click', openConfirm);
$('#close-dialog').onclick = () => dialog.close();
$('#to-top').onclick = () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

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

// Íconos y sello decorativo de la portada (SVG inline, aria-hidden).
const ICON_GLASS = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8l-1 7a3 3 0 0 1-6 0L8 3z"/><path d="M12 13v8M9 21h6"/></svg>';
const ICON_CLOCK = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const ICON_CHECK = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const SEAL = `<svg viewBox="0 0 440 440" aria-hidden="true" focusable="false">
  <defs>
    <path id="seal-top" d="M 70 220 A 150 150 0 0 1 370 220"/>
    <path id="seal-bottom" d="M 60 220 A 160 160 0 0 0 380 220"/>
  </defs>
  <circle class="glow" cx="220" cy="220" r="214"/>
  <circle class="ring" cx="220" cy="220" r="210"/>
  <circle class="ring" cx="220" cy="220" r="152"/>
  <circle class="ring" cx="220" cy="220" r="100"/>
  <text><textPath href="#seal-top" startOffset="50%" text-anchor="middle">Una celebración</textPath></text>
  <text><textPath href="#seal-bottom" startOffset="50%" text-anchor="middle">hecha entre amigos</textPath></text>
  <path class="mark" d="M220 190v60M190 205l60 30M190 235l60-30"/>
</svg>`;

async function renderHome() {
  await loadConfig();
  const { confirmed, event, closed } = config;
  const off = closed ? 'disabled' : '';
  floatConfirm.disabled = closed;
  const notice = closed ? 'Las confirmaciones ya cerraron.' : '';
  const closesAt = esc(fmtDate(event.closesAt));
  view.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">Diciembre · ${esc(event.city)}</p>
        <h1>Una noche para <em>recordar juntos.</em></h1>
        <p class="lead">Una buena mesa, los amigos de siempre y una Navidad que se disfruta sin apuros.</p>
        <div class="actions">
          <button class="btn" id="open-confirm" data-open-confirm ${off}>Confirmar asistencia</button>
          <a class="btn secondary" href="#/resultados">Ver menú y resultados</a>
        </div>
        ${notice ? `<p class="form-error">${notice}</p>` : ''}
      </div>
      <div class="seal">${SEAL}</div>
      <p class="hero-foot"><span>01 / 03</span>Compartir · Elegir · Celebrar</p>
    </section>

    <section class="strip" aria-label="Cierre de votaciones">
      <div class="strip-info">
        ${ICON_CLOCK}
        <div>
          <p class="strip-label">Cierre de votaciones</p>
          <p class="strip-date">${closesAt}</p>
        </div>
      </div>
      ${closed ? '' : countdownHtml()}
      <p class="strip-tz">Hora de Ecuador <span>UTC−5</span></p>
    </section>

    <section class="plan">
      <div class="section-head">
        <div>
          <p class="eyebrow">El plan, en pocas palabras</p>
          <h2>Una mesa, muchas decisiones.</h2>
        </div>
        <p class="note">Cada invitado elige sus guarniciones. El postre ganador será para todos.</p>
      </div>
      <div class="plan-grid">
        <article class="card plan-card">
          <span class="icon-ring">${ICON_GLASS}</span>
          <p class="eyebrow">El encuentro</p>
          <h3>Cena navideña</h3>
          <p>Para la cena entre amigos en ${esc(event.city)}.</p>
        </article>
        <article class="card plan-card cream">
          <div class="plan-top">
            <p class="eyebrow">El centro de la mesa</p>
            <span class="pill">${ICON_CHECK}Por elegir</span>
          </div>
          <h3>Proteína por votación</h3>
          <p>La proteína y el postre se deciden por votación grupal.</p>
        </article>
        <article class="card plan-card dark">
          <p class="eyebrow">La lista</p>
          <div class="big">${confirmadosLabel(confirmed)}</div>
          <a class="btn secondary" href="#/resultados">Ver la lista</a>
        </article>
      </div>
    </section>

    <section class="band">
      <div>
        <p class="eyebrow">¿Te sumas?</p>
        <h2>Confirma y elige en un solo paso.</h2>
        <p class="lead">La proteína y el postre se deciden por votación grupal y cada persona elige sus guarniciones.</p>
        <p class="band-foot">Hasta el ${closesAt}</p>
      </div>
      <div class="band-action">
        <button class="btn" data-open-confirm ${off}>Llenar mi ficha</button>
        <span class="pill-ok">${confirmadosLabel(confirmed)}</span>
      </div>
    </section>`;
  view.querySelectorAll('[data-open-confirm]').forEach((b) => b.addEventListener('click', openConfirm));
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
    <div class="card"><div class="big">${confirmadosLabel(r.confirmed)}</div>
      ${r.confirmed ? '' : '<div>Todavía no hay confirmados.</div>'}</div>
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
      const { guest, closed, invitees } = res.data;
      const link = fichaUrl(alias, token);
      view.innerHTML = `<h2>Mi ficha</h2><p class="lead">${closed ? 'Las confirmaciones ya cerraron; solo puedes consultar tu ficha.' : 'Puedes cambiar tus elecciones hasta el cierre.'}</p>${formHtml(guest)}<div class="card"><b>Tu enlace personal</b><div class="link-box">${esc(link)}</div><div class="send-links" id="send-links">${sendLinksHtml(guest, link, closed)}</div></div>
        <section class="invitees" aria-labelledby="invitees-title">
          <h3 id="invitees-title">Personas que agregaste</h3>
          <div class="actions"><button class="btn" id="add-guest"${closed ? ' disabled' : ''}>Agregar a alguien</button></div>
          ${invitees.length ? `<ul class="registrados">${invitees.map((p) => personHtml(p, closed)).join('')}</ul>` : '<p class="hint">Aún no has agregado a nadie.</p>'}
        </section>`;
      $('#add-guest').onclick = () => openInvite({ alias, token });
      wireCopy(view);
      const form = $('#guest-form');
      if (closed) form.querySelectorAll('input,select,button').forEach((n) => (n.disabled = true));
      else wireForm(view, {
        editing: true,
        token,
        // "sent" son los datos ya guardados: el botón de envío usa el canal y contacto actuales.
        onSaved: (_, sent) => {
          $('#form-error').textContent = '';
          $('#form-error').style.color = 'var(--ink)';
          $('#form-error').textContent = 'Cambios guardados.';
          $('#send-links').innerHTML = sendLinksHtml(sent, link, closedNow());
        },
      });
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
  const { guests } = res.data;
  const name = (list, id) => list.find((o) => o.id === id)?.label ?? id;
  view.innerHTML = `<h2>Administración</h2><p>${confirmadosLabel(guests.length)}</p>
    <div class="actions"><button class="btn secondary" id="csv">Descargar CSV</button><button class="btn secondary" id="logout">Salir</button></div>
    <div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Contacto</th><th>Proteína</th><th>Postre</th><th>Arroz</th><th>Ensalada</th><th>Invitado por</th><th>Enlace</th><th></th></tr></thead><tbody>
    ${guests.map((g, i) => `<tr><td>${esc(g.fullName)}<br><small>${esc(g.alias)}</small></td><td>${esc(g.email || g.phone)}</td><td>${esc(name(config.proteins, g.proteinVote))}</td><td>${esc(name(config.desserts, g.dessertVote))}</td><td>${esc(name(config.rices, g.rice))}</td><td>${esc(name(config.salads, g.salad))}</td><td>${g.invitedBy ? esc(guests.find((x) => x.alias === g.invitedBy)?.fullName ?? g.invitedBy) : '—'}</td><td><button class="btn secondary" data-copy="${i}">Copiar enlace</button></td><td><button class="btn secondary" data-del="${esc(g.alias)}">Borrar</button></td></tr>`).join('')}
    </tbody></table></div>
    <div id="admin-link"></div>`;
  $('#logout').onclick = () => { sessionStorage.removeItem('adminKey'); renderAdmin(); };
  // Enlace personal del invitado (token solo disponible para la administración). Si el portapapeles no está, se muestra seleccionable.
  view.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => {
    const g = guests[+b.dataset.copy];
    const link = fichaUrl(g.alias, g.token);
    try {
      await navigator.clipboard.writeText(link);
      b.textContent = 'Copiado';
      setTimeout(() => (b.textContent = 'Copiar enlace'), 1500);
    } catch {
      $('#admin-link').innerHTML = `<div class="card"><p>Copia el enlace de <b>${esc(g.fullName)}</b>:</p><div class="link-box" id="admin-link-box">${esc(link)}</div></div>`;
      const range = document.createRange();
      range.selectNodeContents($('#admin-link-box'));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  }));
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
  currentView = name;
  syncFloatConfirm();
  if (name === 'results') return renderResults();
  if (name === 'ficha') return renderFicha(rest.join('/'));
  if (name === 'admin') return renderAdmin();
  return renderHome();
}
addEventListener('hashchange', render);
render();
