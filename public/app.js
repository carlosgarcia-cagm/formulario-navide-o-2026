import { isValidPhone, maskPhone, PHONE_ERROR, toLocalPhone, toWhatsappNumber } from './phone.js';
import { aliasError, emailError, nameError, slugify } from './input-rules.js';
import { buildGuestsCsv, printColWidths, printNoWrap } from './admin-export.js';
import { buildKitchenCsv, kitchenSections, kitchenSummary } from './kitchen.js';
import { winnerLine } from './winners.js';
import { centsToInput, formatUsd, parseUsdToCents, saldoLabel } from './money.js';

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
        <p class="note">Cada invitado elige sus guarniciones. El postre con más votos será para todos; si hay empate, se decide en el grupo.</p>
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
  const max = list[0]?.votes ?? 0;
  return `<div class="card"><h3>${esc(title)}</h3>${list.map((o) => `
    <div class="bar-row"><div class="top"><span class="${max > 0 && o.votes === max ? 'badge-win' : ''}">${esc(o.label)}</span><span>${o.votes}</span></div>
    <div class="meter"><i style="width:${total ? (o.votes / total) * 100 : 0}%"></i></div></div>`).join('')}</div>`;
}

// Tu menú (ficha): nombre, proteína y precio por persona. menu viene de la ficha; null si no hay elección válida.
function menuHtml(menu) {
  if (!menu) return '';
  return `<div class="card"><b>Tu menú</b>
    <p>${esc(menu.name)}</p>
    <p>Proteína: ${esc(menu.proteinLabel)}</p>
    <p>Precio por persona: <b>${esc(formatUsd(menu.priceCents))}</b></p></div>`;
}

async function renderResults() {
  const { data: r } = await api('/api/results');
  const names = (list) => {
    const bold = list.map((o) => `<b>${esc(o.label)}</b>`);
    return bold.length <= 1 ? bold.join('') : `${bold.slice(0, -1).join(', ')} y ${bold[bold.length - 1]}`;
  };
  const win = (list) => (list.length ? names(list) : '<i>Sin votos todavía</i>');
  const tie = r.winners.protein.length > 1 || r.winners.dessert.length > 1;
  view.innerHTML = `
    <h2>Resultados</h2>
    <div class="card"><div class="big">${confirmadosLabel(r.confirmed)}</div>
      ${r.confirmed ? '' : '<div>Todavía no hay confirmados.</div>'}</div>
    <div class="card"><h3>Ganadores para todos</h3><p>Proteína: ${win(r.winners.protein)}</p><p>Postre: ${win(r.winners.dessert)}</p>
      ${tie ? '<p><i>Empate: la decisión se resuelve en el grupo.</i></p>' : ''}
      <small>${r.closed ? 'Votación cerrada.' : 'Resultado parcial: puede cambiar hasta el cierre.'}</small></div>
    ${bars('Votación de proteína', r.proteins, r.confirmed)}
    ${bars('Votación de postre', r.desserts, r.confirmed)}
    ${bars('Arroces elegidos', r.rices, r.confirmed)}
    ${bars('Ensaladas elegidas', r.salads, r.confirmed)}
    <div class="card"><h3>Precio por menú</h3>
      ${r.menus.map((m) => `<p><b>${esc(m.menu)}</b> (${esc(m.proteinLabel)}): ${esc(formatUsd(m.priceCents))} por persona</p>`).join('')}
      <small>Pedido mínimo: 10 personas</small></div>`;
}

async function renderFicha(rest) {
  await loadConfig();
  const [alias, query = ''] = (rest || '').split('?');
  const token = new URLSearchParams(query).get('k');
  if (alias && token) {
    const res = await api(`/api/guests/${alias}?k=${encodeURIComponent(token)}`);
    if (res.ok) {
      const { guest, closed, invitees, menu } = res.data;
      const link = fichaUrl(alias, token);
      view.innerHTML = `<h2>Mi ficha</h2><p class="lead">${closed ? 'Las confirmaciones ya cerraron; solo puedes consultar tu ficha.' : 'Puedes cambiar tus elecciones hasta el cierre.'}</p>${formHtml(guest)}<div class="card"><b>Tu enlace personal</b><div class="link-box">${esc(link)}</div><div class="send-links" id="send-links">${sendLinksHtml(guest, link, closed)}</div></div>
        <section class="invitees" aria-labelledby="invitees-title">
          <h3 id="invitees-title">Personas que agregaste</h3>
          <div class="actions"><button class="btn" id="add-guest"${closed ? ' disabled' : ''}>Agregar a alguien</button></div>
          ${invitees.length ? `<ul class="registrados">${invitees.map((p) => personHtml(p, closed)).join('')}</ul>` : '<p class="hint">Aún no has agregado a nadie.</p>'}
        </section>
        <div id="guest-menu">${menuHtml(menu)}</div>`;
      $('#add-guest').onclick = () => openInvite({ alias, token });
      wireCopy(view);
      const form = $('#guest-form');
      if (closed) form.querySelectorAll('input,select,button').forEach((n) => (n.disabled = true));
      else wireForm(view, {
        editing: true,
        token,
        // "sent" son los datos ya guardados: el botón de envío usa el canal y contacto actuales.
        onSaved: async (_, sent) => {
          $('#form-error').textContent = '';
          $('#form-error').style.color = 'var(--ink)';
          $('#form-error').textContent = 'Cambios guardados.';
          $('#send-links').innerHTML = sendLinksHtml(sent, link, closedNow());
          // El precio depende de la proteína elegida: se vuelve a cargar la ficha para actualizar "Tu menú".
          const fresh = await api(`/api/guests/${alias}?k=${encodeURIComponent(token)}`);
          if (fresh.ok) $('#guest-menu').innerHTML = menuHtml(fresh.data.menu);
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

// Administración: menús desplegables (opciones por invitado y Descargar). Un solo juego de listeners a nivel módulo.
// Cada disparador lleva .admin-menu-trigger; el contenedor .admin-menu agrupa disparador y lista.
const ADMIN_KEBAB_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
const ADMIN_GEAR_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

// Columnas de la tabla de administración. "nombre" es fija (no se puede ocultar). Las ocultas se guardan en localStorage 'adminCols'.
const ADMIN_COLS = [
  { key: 'nombre', label: 'Nombre y Apellido', fixed: true },
  { key: 'contacto', label: 'Contacto' },
  { key: 'proteina', label: 'Proteína' },
  { key: 'postre', label: 'Postre' },
  { key: 'arroz', label: 'Arroz' },
  { key: 'ensalada', label: 'Ensalada' },
  { key: 'invitado', label: 'Invitado por' },
  { key: 'precio', label: 'Precio' },
  { key: 'pagado', label: 'Pagado' },
  { key: 'saldo', label: 'Saldo' },
];
function readHiddenCols() {
  try {
    const saved = JSON.parse(localStorage.getItem('adminCols') || '[]');
    return new Set(Array.isArray(saved) ? saved.filter((k) => ADMIN_COLS.some((c) => c.key === k && !c.fixed)) : []);
  } catch { return new Set(); }
}
function saveHiddenCols(hidden) {
  try { localStorage.setItem('adminCols', JSON.stringify([...hidden])); } catch { /* sin almacenamiento: solo esta sesión */ }
}

function setAdminMenu(menu, open) {
  const list = menu.querySelector('.admin-menu-list');
  const trigger = menu.querySelector('.admin-menu-trigger');
  list.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (!open) return;
  // position: fixed para que la tabla con scroll no lo recorte; se ubica junto al disparador.
  const r = trigger.getBoundingClientRect();
  const h = list.offsetHeight;
  list.style.left = `${Math.max(8, r.right - list.offsetWidth)}px`;
  list.style.top = `${r.bottom + h + 6 > innerHeight ? r.top - h - 6 : r.bottom + 6}px`;
}
function closeAdminMenus(except = null) {
  document.querySelectorAll('.admin-menu').forEach((m) => {
    if (m !== except && !m.querySelector('.admin-menu-list').hidden) setAdminMenu(m, false);
  });
}
// Abre/cierra un menú al pulsar su disparador; al abrir, el foco va a la primera opción.
const wireAdminTrigger = (trigger) => (trigger.onclick = () => {
  const m = trigger.closest('.admin-menu');
  const open = trigger.getAttribute('aria-expanded') !== 'true';
  closeAdminMenus(m);
  setAdminMenu(m, open);
  if (open) m.querySelector('.admin-menu-list button:not(:disabled), .admin-menu-list input:not(:disabled)').focus();
});
document.addEventListener('click', (e) => { if (!e.target.closest?.('.admin-menu')) closeAdminMenus(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const trigger = document.querySelector('.admin-menu-trigger[aria-expanded="true"]');
  if (!trigger) return;
  setAdminMenu(trigger.closest('.admin-menu'), false);
  trigger.focus();
});
// Con scroll o cambio de tamaño el menú fijo se cierra para no quedar desalineado.
addEventListener('scroll', () => closeAdminMenus(), true);
addEventListener('resize', () => closeAdminMenus());

// Resumen de cocina (tarjeta y PDF): mismas secciones de kitchenSections(), sin nombres de invitados. Todo pasa por esc().
function kitchenHtml(s) {
  const sections = kitchenSections(s)
    .map((sec) => `<h4>${esc(sec.title)}</h4><ul>${sec.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${sec.note ? `<p class="kitchen-note">${esc(sec.note)}</p>` : ''}`)
    .join('');
  return `<div class="kitchen-summary">${sections}</div>`;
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
  view.innerHTML = `<h2>Administración</h2><p class="lead">Cargando…</p>`;
  // La vista necesita la config (proteínas, postres, arroces, ensaladas). Al recargar en #/admin aún no está cargada: se pide junto con la lista.
  const [res] = await Promise.all([
    api('/api/admin/guests', { headers: { authorization: `Bearer ${key}` } }),
    loadConfig(),
  ]);
  if (!res.ok) { sessionStorage.removeItem('adminKey'); return login('Clave incorrecta o no configurada.'); }
  const { guests } = res.data;
  const name = (list, id) => list.find((o) => o.id === id)?.label ?? id;
  // Valores crudos (sin escapar) por clave de ADMIN_COLS. Lo usan la tabla, las tarjetas, el CSV y el PDF.
  const values = (g) => ({
    nombre: g.fullName,
    contacto: g.email || g.phone || '',
    proteina: name(config.proteins, g.proteinVote),
    postre: name(config.desserts, g.dessertVote),
    arroz: name(config.rices, g.rice),
    ensalada: name(config.salads, g.salad),
    invitado: g.invitedBy ? (guests.find((x) => x.alias === g.invitedBy)?.fullName ?? g.invitedBy) : '—',
    precio: formatUsd(g.dueCents),
    pagado: formatUsd(g.paidCents),
    saldo: saldoLabel(g.balanceCents),
  });
  // Mismos datos para ambas vistas: tabla y tarjetas usan estos campos (ya escapados para HTML).
  const fields = (g) => {
    const v = values(g);
    return ADMIN_COLS.slice(1).map((c) => [c.label, esc(v[c.key])]);
  };
  // Un solo control por invitado: botón de tres puntos con menú (Copiar enlace / Borrar). Mismos data-copy / data-del en ambas vistas.
  const menu = (i, g) => `<div class="admin-menu">
      <button type="button" class="admin-kebab admin-menu-trigger" aria-label="Opciones de ${esc(g.fullName)}" title="Opciones de ${esc(g.fullName)}" aria-expanded="false">${ADMIN_KEBAB_SVG}</button>
      <div class="admin-menu-list" hidden>
        <button type="button" data-copy="${i}">Copiar enlace</button>
        <button type="button" data-pay="${i}">Registrar pago</button>
        <button type="button" class="admin-danger" data-del="${esc(g.alias)}">Borrar</button>
      </div>
    </div>`;
  // Columnas ocultas por la preferencia guardada (solo afecta a la tabla; las tarjetas muestran todo).
  const hiddenCols = readHiddenCols();
  const hiddenAttr = (key) => (hiddenCols.has(key) ? ' hidden' : '');
  // Columnas que se exportan (CSV y PDF): las visibles según "Mostrar columnas". "nombre" siempre va.
  const visibleCols = () => ADMIN_COLS.filter((c) => c.fixed || !hiddenCols.has(c.key));
  // Engranaje de opciones (Mostrar columnas · Recargar). En tabla va en el encabezado; en tarjetas, en la barra de herramientas.
  const optionsMenu = (triggerClass) => `<div class="admin-menu admin-options">
      <button type="button" class="admin-menu-trigger ${triggerClass}" aria-label="Opciones de la lista" title="Opciones de la lista" aria-expanded="false">${ADMIN_GEAR_SVG}</button>
      <div class="admin-menu-list admin-options-list" hidden>
        <fieldset class="admin-menu-section">
          <legend>Mostrar columnas</legend>
          ${ADMIN_COLS.map((c) => `<label class="admin-check"><input type="checkbox" data-colcheck="${c.key}"${c.fixed ? ' checked disabled' : hiddenCols.has(c.key) ? '' : ' checked'}> ${c.label}</label>`).join('')}
        </fieldset>
        <button type="button" id="admin-reload">Recargar</button>
      </div>
    </div>`;
  const fieldKeys = ADMIN_COLS.slice(1).map((c) => c.key); // mismo orden que fields()
  const tableHtml = `<div class="table-wrap admin-table-wrap"><table><thead><tr>${ADMIN_COLS.map((c) => `<th data-col="${c.key}"${hiddenAttr(c.key)}>${c.label}</th>`).join('')}<th class="admin-actions"><span class="admin-sr-only">Acciones</span>${optionsMenu('admin-gear-head')}</th></tr></thead><tbody>
    ${guests.map((g, i) => `<tr><td data-col="nombre">${esc(g.fullName)}<br><small>${esc(g.alias)}</small></td>${fields(g).map(([, v], j) => `<td data-col="${fieldKeys[j]}"${hiddenAttr(fieldKeys[j])}>${v}</td>`).join('')}<td class="admin-actions">${menu(i, g)}</td></tr>`).join('')}
    </tbody></table></div>`;
  const cardsHtml = `<div class="admin-cards">${guests.map((g, i) => `<article class="card admin-guest">
    <div class="admin-guest-head"><div><h3>${esc(g.fullName)}</h3><small>${esc(g.alias)}</small></div>${menu(i, g)}</div>
    <dl>${fields(g).map(([label, v]) => `<dt>${label}</dt><dd>${v}</dd>`).join('')}</dl>
  </article>`).join('')}</div>`;
  // Ganador de cada votación con la regla de Resultados (todos los empatados; "(empate)"; sin votos). Se calcula sobre los invitados de esta lista.
  // winnerLine ya aplica la regla; aquí solo se escapa y se marca el empate. Lo usan el resumen de la vista y el PDF.
  const winnerText = (options, votes) => {
    const w = winnerLine(options, votes);
    if (!w) return '<i>Sin votos todavía</i>';
    return `<b>${esc(w.label)}</b>${w.tie ? ' (empate)' : ''}`;
  };
  const winnersLineHtml = () => `Proteína ganadora: ${winnerText(config.proteins, guests.map((g) => g.proteinVote))} · Postre ganador: ${winnerText(config.desserts, guests.map((g) => g.dessertVote))}`;
  const winnersHtml = `<div class="card admin-winners"><p>${winnersLineHtml()}</p></div>`;
  const kitchenCardHtml = `<div class="card admin-kitchen">
      <div class="admin-kitchen-head"><h3>Resumen de cocina</h3><button type="button" class="btn secondary" id="export-kitchen-pdf">Exportar PDF</button></div>
      ${kitchenHtml(kitchenSummary(guests, config))}
    </div>`;
  view.innerHTML = `<div class="admin-head"><h2>Administración</h2><button class="btn secondary admin-logout" id="logout">Salir</button></div>
    <p>${confirmadosLabel(guests.length)}</p>
    ${winnersHtml}
    ${kitchenCardHtml}
    <div class="actions admin-actions-bar">
      <div class="admin-menu admin-download">
        <button type="button" class="btn secondary admin-menu-trigger" aria-expanded="false">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>Descargar<svg class="admin-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="admin-menu-list" hidden>
          <button type="button" id="download-csv">CSV</button>
          <button type="button" id="download-pdf">PDF</button>
          <button type="button" id="download-kitchen-csv">Resumen de cocina (CSV)</button>
        </div>
      </div>
      <div class="admin-view-toggle" role="group" aria-label="Forma de mostrar la lista">
        <button type="button" data-view="table" aria-label="Ver lista como tabla" aria-pressed="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/></svg><span class="admin-view-label">Tabla</span>
        </button>
        <button type="button" data-view="cards" aria-label="Ver lista como tarjetas" aria-pressed="false">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg><span class="admin-view-label">Tarjetas</span>
        </button>
      </div>
      <div id="admin-options-slot" class="admin-options-slot"></div>
    </div>
    <div id="admin-msg" class="form-error" role="alert"></div>
    <div id="admin-list" class="admin-list"></div>
    <div id="admin-link"></div>
    <div id="admin-payment"></div>`;
  $('#logout').onclick = () => { sessionStorage.removeItem('adminKey'); renderAdmin(); };
  // Descargar: CSV y PDF se arman en el cliente con los datos ya cargados y solo con las columnas visibles.
  const download = view.querySelector('.admin-download');
  wireAdminTrigger(download.querySelector('.admin-menu-trigger'));
  // CSV: sin tokens ni enlaces; los valores salen de values(), que solo tiene campos de la tabla.
  const saveCsv = (csv, filename) => {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  const exportCsv = () => saveCsv(buildGuestsCsv(visibleCols(), guests.map(values)), 'invitados.csv');
  $('#download-csv').onclick = () => {
    setAdminMenu(download, false);
    exportCsv();
  };
  // Resumen de cocina en CSV: mismos conteos y totales que la pantalla (kitchenSummary).
  $('#download-kitchen-csv').onclick = () => {
    setAdminMenu(download, false);
    saveCsv(buildKitchenCsv(kitchenSummary(guests, config)), 'resumen-cocina.csv');
  };
  // PDF: el servidor no lo genera. Se abre una hoja de impresión limpia con los datos ya cargados y se llama a print();
  // el usuario elige "Guardar como PDF". Todo valor pasa por esc(); sin tokens ni enlaces.
  const exportPdf = () => {
    const msg = $('#admin-msg');
    msg.textContent = '';
    // window.open debe ir en el mismo gesto del usuario (antes de cualquier await) para que el navegador no lo bloquee.
    const w = window.open('', '_blank');
    if (!w) { msg.textContent = 'El navegador bloqueó la ventana para generar el PDF. Permite las ventanas emergentes de este sitio e inténtalo de nuevo.'; return; }
    w.opener = null;
    const title = 'Cena Navideña entre Amigos — Invitados';
    const cols = visibleCols();
    // Anchos mínimos por columna (ver printColWidths) y no partir montos ni contacto (printNoWrap).
    const colgroup = printColWidths(cols).map((mm) => `<col style="width:${mm}mm">`).join('');
    const rows = guests.map((g) => {
      const v = values(g);
      return `<tr>${cols.map((c) => `<td${printNoWrap(c.key) ? ' class="nw"' : ''}>${esc(v[c.key])}</td>`).join('')}</tr>`;
    }).join('');
    w.document.open();
    // El CSS vive solo en esta hoja de impresión; no toca la app.
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1d2e27; font-size: 10pt; }
  h1 { font-size: 16pt; margin: 0 0 4pt; }
  .meta { margin: 0 0 12pt; color: #4a5a53; }
  table { width: 100%; border-collapse: collapse; table-layout: auto; }
  thead { display: table-header-group; }
  tbody { display: table-row-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { text-align: left; vertical-align: top; padding: 5pt 6pt; border-bottom: .5pt solid #bfc8c2; overflow-wrap: break-word; }
  th { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .5pt; background: #eef1ec; border-bottom: 1pt solid #1d2e27; white-space: nowrap; }
  td.nw { white-space: nowrap; }
  td small { color: #4a5a53; }
  .empty { color: #4a5a53; font-style: italic; }
  .winners { margin: 14pt 0 0; padding-top: 8pt; border-top: 1pt solid #1d2e27; break-inside: avoid; }
  .winners p { margin: 0; }
  @media screen { body { margin: 24px; } }
</style></head><body>
<h1>${esc(title)}</h1>
<p class="meta">Generado el ${esc(fmtDate(new Date().toISOString()))} · ${esc(confirmadosLabel(guests.length))}</p>
<table>
<colgroup>${colgroup}</colgroup>
<thead><tr>${cols.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('')}</tr></thead>
<tbody>${rows || `<tr><td class="empty" colspan="${cols.length}">Aún no hay invitados.</td></tr>`}</tbody>
</table>
<div class="winners"><p>${winnersLineHtml()}</p></div>
</body></html>`);
    w.document.close();
    // Se imprime cuando la hoja termina de cargar, para que la tabla ya esté pintada.
    w.onload = () => { w.focus(); w.print(); };
  };
  $('#download-pdf').onclick = () => {
    setAdminMenu(download, false);
    exportPdf();
  };
  // Resumen de cocina en PDF: hoja A4 vertical, mismas líneas que la tarjeta (sin nombres). Mismo gesto de usuario que exportPdf.
  const exportKitchenPdf = () => {
    const msg = $('#admin-msg');
    msg.textContent = '';
    const w = window.open('', '_blank');
    if (!w) { msg.textContent = 'El navegador bloqueó la ventana para generar el PDF. Permite las ventanas emergentes de este sitio e inténtalo de nuevo.'; return; }
    w.opener = null;
    const title = 'Resumen de cocina — Cena Navideña entre Amigos';
    w.document.open();
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1d2e27; font-size: 11pt; }
  h1 { font-size: 16pt; margin: 0 0 4pt; }
  .meta { margin: 0 0 14pt; color: #4a5a53; }
  .kitchen-summary h4 { font-size: 12pt; margin: 12pt 0 4pt; padding-bottom: 3pt; border-bottom: 1pt solid #1d2e27; }
  .kitchen-summary h4:first-child { margin-top: 0; }
  .kitchen-summary ul { margin: 0; padding-left: 16pt; }
  .kitchen-summary li { margin: 0 0 3pt; }
  .kitchen-summary .kitchen-note { margin: -1pt 0 0 16pt; font-size: 9pt; color: #4a5a53; }
  @media screen { body { margin: 24px; } }
</style></head><body>
<h1>${esc(title)}</h1>
<p class="meta">Generado el ${esc(fmtDate(new Date().toISOString()))}</p>
${kitchenHtml(kitchenSummary(guests, config))}
</body></html>`);
    w.document.close();
    // Se imprime cuando la hoja termina de cargar.
    w.onload = () => { w.focus(); w.print(); };
  };
  $('#export-kitchen-pdf').onclick = () => exportKitchenPdf();
  // Enlace personal del invitado (token solo disponible para la administración). Si el portapapeles no está, se muestra seleccionable.
  const copyLink = async (b) => {
    const g = guests[+b.dataset.copy];
    const link = fichaUrl(g.alias, g.token);
    const m = b.closest('.admin-menu');
    try {
      await navigator.clipboard.writeText(link);
      b.textContent = 'Copiado';
      setTimeout(() => { b.textContent = 'Copiar enlace'; setAdminMenu(m, false); }, 1500);
    } catch {
      setAdminMenu(m, false);
      $('#admin-link').innerHTML = `<div class="card"><p>Copia el enlace de <b>${esc(g.fullName)}</b>:</p><div class="link-box" id="admin-link-box">${esc(link)}</div></div>`;
      const range = document.createRange();
      range.selectNodeContents($('#admin-link-box'));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  };
  // Registrar pago: formulario bajo la lista. El monto escrito es el total pagado por la persona (no se suma).
  const openPayment = (g) => {
    const box = $('#admin-payment');
    box.innerHTML = `<div class="card"><form id="payment-form" novalidate>
        <p><b>${esc(g.fullName)}</b> · Precio: ${esc(formatUsd(g.dueCents))}</p>
        <label for="payment-amount">Total pagado (USD)</label>
        <input id="payment-amount" inputmode="decimal" autocomplete="off" value="${esc(centsToInput(g.paidCents))}">
        <div class="form-error" id="payment-error" role="alert"></div>
        <div class="actions"><button class="btn" type="submit">Guardar pago</button><button class="btn secondary" type="button" id="payment-cancel">Cancelar</button></div>
      </form></div>`;
    $('#payment-cancel').onclick = () => { box.innerHTML = ''; };
    $('#payment-form').onsubmit = async (e) => {
      e.preventDefault();
      const cents = parseUsdToCents($('#payment-amount').value);
      if (cents === null) { $('#payment-error').textContent = 'Escribe un monto válido, por ejemplo 13,50 (máximo $10.000).'; return; }
      const res = await api(`/api/admin/guests/${g.alias}/payment`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ paidCents: cents }),
      });
      if (!res.ok) { $('#payment-error').textContent = 'No se pudo guardar el pago. Inténtalo de nuevo.'; return; }
      renderAdmin();
    };
    $('#payment-amount').focus();
  };
  const removeGuest = async (b) => {
    setAdminMenu(b.closest('.admin-menu'), false);
    const nombre = guests.find((x) => x.alias === b.dataset.del)?.fullName ?? b.dataset.del;
    if (!confirm(`¿Borrar a ${nombre}? Se quitará de la lista y no se puede deshacer.`)) return;
    await api(`/api/admin/guests/${b.dataset.del}`, { method: 'DELETE', headers: { authorization: `Bearer ${key}` } });
    renderAdmin();
  };
  // Pinta la lista en la vista pedida y vuelve a enlazar botones de opciones, copiar y borrar (la lista se reemplaza completa).
  const drawList = (mode) => {
    const list = $('#admin-list');
    list.innerHTML = mode === 'cards' ? cardsHtml : tableHtml;
    // El engranaje está en el encabezado de la tabla; en tarjetas (sin encabezado) se muestra en la barra.
    $('#admin-options-slot').innerHTML = mode === 'cards' ? optionsMenu('btn secondary admin-gear') : '';
    list.querySelectorAll('.admin-kebab').forEach(wireAdminTrigger);
    list.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copyLink(b)));
    list.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => {
      setAdminMenu(b.closest('.admin-menu'), false);
      openPayment(guests[+b.dataset.pay]);
    }));
    list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => removeGuest(b)));
    // Opciones: marcar casillas no cierra el menú; Recargar sí.
    view.querySelectorAll('.admin-options .admin-menu-trigger').forEach(wireAdminTrigger);
    view.querySelectorAll('[data-colcheck]').forEach((cb) => (cb.onchange = () => {
      const key = cb.dataset.colcheck;
      if (cb.checked) hiddenCols.delete(key); else hiddenCols.add(key);
      view.querySelectorAll(`[data-col="${key}"]`).forEach((el) => (el.hidden = !cb.checked));
      saveHiddenCols(hiddenCols);
    }));
    view.querySelector('#admin-reload').onclick = () => {
      closeAdminMenus();
      renderAdmin();
    };
    view.querySelectorAll('[data-view]').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.view === mode)));
  };
  view.querySelectorAll('[data-view]').forEach((t) => (t.onclick = () => {
    try { localStorage.setItem('adminView', t.dataset.view); } catch { /* sin almacenamiento: solo esta sesión */ }
    drawList(t.dataset.view);
  }));
  let mode = 'table';
  try { if (localStorage.getItem('adminView') === 'cards') mode = 'cards'; } catch { /* valor por defecto */ }
  drawList(mode);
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
