import { isValidPhone, maskPhone, PHONE_ERROR, toLocalPhone, toWhatsappNumber } from './phone.js';
import { aliasError, emailError, nameError, slugify } from './input-rules.js';
import { buildGuestsCsv, printColWidths, printNoWrap } from './admin-export.js';
import { buildKitchenCsv, kitchenSections, kitchenSummary } from './kitchen.js';
import { winnerLine } from './winners.js';
import { centsToInput, formatUsd, parseUsdToCents, saldoLabel } from './money.js';
import { PROOF_MAX_UPLOADS, allocationError, chooseProofFile, chooseProofFromClipboard, defaultAllocationCents, firstImageFromItems, owedCents, adminMenuItems, assignableGuests, confirmOutcome, manualPaymentTotal, proofLabel, todayInGuayaquil, validatePayment, pendingUploadsOf, reviewAlert, canViewProofs, proofActions, canConfirmProof, proofFormErrors, proofStatusLabel, proofZoneState, sizeLabel, viewerNav } from './proofs.js';
import { compressProofImage } from './proof-image.js';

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
  return `<section class="card" aria-labelledby="menu-title"><h3 id="menu-title">Tu menú</h3>
    <dl class="ficha-dl">
      <dt>Menú</dt><dd>${esc(menu.name)}</dd>
      <dt>Proteína</dt><dd>${esc(menu.proteinLabel)}</dd>
      <dt>Precio por persona</dt><dd><b>${esc(formatUsd(menu.priceCents))}</b></dd>
    </dl></section>`;
}

// Fila de una persona agregada, solo en Mi ficha: nombre, alias y estado a la izquierda; acciones a la derecha.
function fichaPersonHtml(p, closed) {
  const link = fichaUrl(p.alias, p.token);
  const contact = p.channel === 'email' ? p.email : p.phone;
  return `
    <li class="registrado ficha-person">
      <div class="ficha-person-main">
        <div><b>${esc(p.fullName)}</b> <small>${esc(p.alias)}</small></div>
        <div class="hint">${esc(chLabel(p.channel))}: ${esc(contact)}</div>
        <span class="ficha-status">Confirmada</span>
      </div>
      <div class="ficha-person-actions">
        <button class="btn secondary" data-copy-link="${esc(link)}">Copiar enlace</button>
        <div class="send-links">${sendLinksHtml(p, link, closed)}</div>
      </div>
      <div class="link-box">${esc(link)}</div>
    </li>`;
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
  revokeProofUrls();
  view.classList.add('ficha-view');
  await loadConfig();
  const [alias, query = ''] = (rest || '').split('?');
  const token = new URLSearchParams(query).get('k');
  if (alias && token) {
    const res = await api(`/api/guests/${alias}?k=${encodeURIComponent(token)}`);
    if (res.ok) {
      const { guest, closed, invitees, menu } = res.data;
      const link = fichaUrl(alias, token);
      // Fecha de cierre en hora de Guayaquil (p. ej., "10 dic, 18:00").
      const closeText = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Guayaquil' }).format(new Date(config.event.closesAt));
      const status = closed ? 'Las confirmaciones cerraron; solo puedes consultar tu ficha.' : `Puedes cambiar tus elecciones hasta el cierre (${closeText}).`;
      view.innerHTML = `
        <header class="ficha-head">
          <h2>Mi ficha</h2>
          <p class="ficha-identity"><b>${esc(guest.fullName)}</b> <small>${esc(alias)}</small></p>
          <p class="lead">${esc(status)}</p>
        </header>
        <div id="guest-menu">${menuHtml(menu)}</div>
        <section class="card" aria-labelledby="data-title">
          <h3 id="data-title">Tus datos y elecciones</h3>
          ${formHtml(guest)}
        </section>
        <section class="card" aria-labelledby="link-title">
          <h3 id="link-title">Tu enlace personal</h3>
          <div class="link-box" tabindex="0" aria-label="Tu enlace personal, solo lectura">${esc(link)}</div>
          <div class="ficha-row-actions"><button class="btn" data-copy-link="${esc(link)}">Copiar enlace</button></div>
          <div class="send-links" id="send-links">${sendLinksHtml(guest, link, closed)}</div>
        </section>
        <section class="card" aria-labelledby="invitees-title">
          <h3 id="invitees-title">Personas que agregaste (${invitees.length})</h3>
          ${invitees.length ? `<ul class="registrados">${invitees.map((p) => fichaPersonHtml(p, closed)).join('')}</ul>` : '<p class="hint">Aún no has agregado a nadie.</p>'}
          <div class="actions"><button class="btn" id="add-guest"${closed ? ' disabled' : ''}>+ Agregar a alguien</button></div>
          ${closed ? '<p class="hint">Las confirmaciones cerraron; ya no se pueden agregar personas.</p>' : ''}
        </section>
        <section class="card my-proofs" id="my-proofs" aria-labelledby="my-proofs-title"></section>`;
      $('#add-guest').onclick = () => openInvite({ alias, token });
      wireCopy(view);
      const form = $('#guest-form');
      // Después del cierre no hay botón de guardar: los campos quedan deshabilitados.
      if (closed) form.querySelector('.actions')?.remove();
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
      await loadMyProofs(alias, token, guest.fullName);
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

// ---- Comprobantes de transferencia (administración, diálogo Pago y Mi ficha) ----
// Reglas puras en proofs.js; compresión en proof-image.js. Aquí solo DOM y llamadas.
const proofUrls = new Set(); // URLs de objeto de imágenes abiertas: se revocan al cerrar o al re-pintar.
const revokeProofUrls = () => { proofUrls.forEach((u) => URL.revokeObjectURL(u)); proofUrls.clear(); };
const authHeader = (key) => ({ authorization: `Bearer ${key}` });
const jsonHeaders = (headers = {}) => ({ ...headers, 'content-type': 'application/json' });

// Mensaje para la persona según el código del servidor. Nunca muestra datos de otras personas.
function proofUploadError(res) {
  if (res.status === 400) return Object.values(res.data?.errors ?? {})[0] ?? 'Revisa los datos del comprobante.';
  if (res.status === 409) return 'Ese comprobante ya estaba subido.';
  if (res.status === 413) return 'La imagen pesa más de 350 KB. Prueba con una captura más pequeña.';
  if (res.status === 429) return res.data?.message ?? 'Ya subiste el máximo de comprobantes.';
  if (res.status === 401) return 'La clave de administración no es válida. Vuelve a entrar.';
  if (res.status === 404) return 'No encontramos tu ficha. Abre tu enlace de nuevo.';
  return 'No se pudo subir el comprobante. Inténtalo de nuevo.';
}
const allocErrorText = (res) =>
  res.data?.message ?? Object.values(res.data?.errors ?? {})[0] ?? (res.status === 403 ? 'Esa persona no está entre las que puedes asignar.' : 'No se pudo asignar. Inténtalo de nuevo.');

// Envía la imagen comprimida. params sin valores vacíos (null, undefined o "") van en la URL.
async function uploadProofRequest(path, headers, image, params) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== '')).toString();
  const res = await api(`${path}?${q}`, { method: 'POST', headers: { ...headers, 'content-type': image.mime }, body: image.blob });
  return res.ok ? { ok: true, data: res.data } : { ok: false, message: proofUploadError(res) };
}

// Icono de subida (SVG inline, sin emoji). Decorativo: el texto de la zona ya dice qué hacer.
const PROOF_UPLOAD_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';

// Zona de subida reutilizable (Mi ficha y administración). Un botón enfocable que abre el selector,
// acepta arrastre y pegado, muestra la vista previa comprimida y no envía hasta pulsar "Enviar".
// Solo la imagen: el dinero (monto, fecha, referencia, pagador) se captura en "Asignación y pago".
// bare: la zona va dentro de otro formulario (diálogo de pago): sin <form> propio ni botón de envío.
function proofUploadHtml(prefix, { bare = false } = {}) {
  const id = (s) => `${prefix}-${s}`;
  const label = 'Enviar comprobante';
  const open = bare ? `<div class="proof-form proof-form--bare" id="${id('form')}">` : `<form class="proof-form" id="${id('form')}" novalidate>`;
  return `${open}
    <div class="proof-zone" id="${id('zone')}" data-state="empty">
      <div class="proof-drop" id="${id('drop')}" role="button" tabindex="0" aria-label="Elegir, arrastrar o pegar una imagen del comprobante" aria-describedby="${id('hint')} ${id('image-error')}">
        <span class="proof-drop-icon">${PROOF_UPLOAD_SVG}</span>
        <span class="proof-drop-title">Elige, arrastra o pega una imagen</span>
        <span class="hint" id="${id('hint')}">JPG, PNG o WebP. Se comprime en tu navegador antes de enviar.</span>
      </div>
      <input type="file" id="${id('file')}" accept="image/jpeg,image/png,image/webp" class="admin-sr-only" tabindex="-1" aria-hidden="true">
      <div class="proof-preview" id="${id('preview')}" hidden>
        <img id="${id('thumb')}" alt="Vista previa de la imagen comprimida">
        <div class="proof-preview-info">
          <p id="${id('size')}"></p>
          <div class="actions proof-preview-actions">
            <button type="button" class="btn secondary" id="${id('remove')}">Quitar</button>
            ${bare ? '' : `<button type="submit" class="btn" id="${id('submit')}">${label}</button>`}
          </div>
        </div>
      </div>
      <p class="form-error proof-message" id="${id('image-error')}" aria-live="polite"></p>
    </div>
    <p class="form-error" id="${id('error')}" aria-live="polite"></p>
  ${bare ? '</div>' : '</form>'}`;
}

// Mensaje de éxito que sobrevive al re-pintado (la lista se vuelve a cargar después de subir).
let proofFlash = '';
const takeProofFlash = () => {
  const m = proofFlash;
  proofFlash = '';
  return m ? `<p class="notice" role="status" aria-live="polite">${esc(m)}</p>` : '';
};

// Enlaza la zona de subida. onSubmit({ payer, amountCents, paidOn, reference, image }) → { ok, message? }.
// Devuelve { getImage() } para que el formulario que contiene la zona use la imagen comprimida. onChange(image|null) avisa de cambios.
function wireProofUpload(form, prefix, { onSubmit, onChange }) {
  if (!form) return;
  const el = (s) => form.querySelector(`#${prefix}-${s}`);
  const zone = el('zone');
  const drop = el('drop');
  const input = el('file');
  const preview = el('preview');
  const thumb = el('thumb');
  const sizeText = el('size');
  const message = el('image-error');
  const formError = el('error');
  const submit = el('submit');
  const submitLabel = submit?.textContent ?? '';
  let image = null; // { blob, mime, bytes } ya comprimida
  let previewUrl = null;
  let busy = false;

  // Pinta la zona según el estado (proofZoneState). La zona se oculta mientras hay vista previa.
  const render = (error = '') => {
    zone.dataset.state = proofZoneState({ busy, hasPreview: Boolean(image), error });
    drop.hidden = Boolean(image) && !busy;
    drop.setAttribute('aria-busy', String(busy));
    drop.querySelector('.proof-drop-title').textContent = busy ? 'Comprimiendo la imagen…' : 'Elige, arrastra o pega una imagen';
    preview.hidden = !image;
  };
  const say = (text) => { message.textContent = text; render(text); };

  // La imagen anterior se conserva si la nueva falla.
  const take = async (file) => {
    busy = true;
    message.textContent = '';
    render();
    let next = null;
    try {
      next = await compressProofImage(file);
    } catch (e) {
      busy = false;
      say(e.message);
      return;
    }
    busy = false;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    image = next;
    previewUrl = URL.createObjectURL(image.blob);
    thumb.src = previewUrl;
    sizeText.textContent = `Lista para enviar: ${sizeLabel(image.bytes)} (${image.mime === 'image/webp' ? 'WebP' : 'JPEG'}).`;
    render();
    onChange?.(image);
    submit?.focus();
  };
  const acceptFiles = (files) => {
    const r = chooseProofFile(files);
    if (r.error) return say(r.error);
    if (r.file) take(r.file);
  };

  // Quitar: libera la vista previa y devuelve el foco a la zona.
  const clear = () => {
    image = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    thumb.removeAttribute('src');
    input.value = '';
    message.textContent = '';
    render();
    onChange?.(null);
    drop.focus();
  };
  el('remove').onclick = clear;

  // Teclado y clic: la zona es un botón; Enter y Espacio abren el selector.
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
  });
  input.onchange = () => { acceptFiles(input.files); input.value = ''; };

  // Arrastrar: resaltar al entrar y preventDefault en dragover para que el drop se dispare.
  const hover = (on) => drop.classList.toggle('is-over', on);
  drop.addEventListener('dragenter', (e) => { e.preventDefault(); hover(true); });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); hover(true); });
  drop.addEventListener('dragleave', (e) => { if (!drop.contains(e.relatedTarget)) hover(false); });
  drop.addEventListener('drop', (e) => { e.preventDefault(); hover(false); acceptFiles(e.dataTransfer?.files); });
  // Soltar fuera de la zona no debe abrir el archivo en la pestaña.
  form.addEventListener('dragover', (e) => e.preventDefault());
  form.addEventListener('drop', (e) => e.preventDefault());

  // Pegar: funciona con el foco dentro de la sección. En un campo de texto sin imagen, el texto se pega normal.
  form.addEventListener('paste', (e) => {
    const hasImage = firstImageFromItems(e.clipboardData?.items);
    if (!hasImage && e.target.matches?.('input:not([type=file])')) return;
    e.preventDefault();
    const r = chooseProofFromClipboard(e.clipboardData?.items);
    if (r.error) return say(r.error);
    take(r.file);
  });

  if (onSubmit) form.onsubmit = async (e) => {
    e.preventDefault();
    formError.textContent = '';
    if (!image) return say('Elige, arrastra o pega una imagen primero.');
    // Estado de envío: botón deshabilitado con aria-busy y texto "Enviando…".
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    submit.textContent = 'Enviando…';
    try {
      const result = await onSubmit({ image });
      if (result && !result.ok) formError.textContent = result.message;
    } catch {
      formError.textContent = 'No se pudo enviar el comprobante. Revisa tu conexión e inténtalo de nuevo.';
    } finally {
      if (submit?.isConnected) {
        submit.disabled = false;
        submit.removeAttribute('aria-busy');
        submit.textContent = submitLabel;
      }
    }
  };
  render();
  return { getImage: () => image };
}

// Insignia del estado de un comprobante (administración o Mi ficha).
const PROOF_BADGE_CLASS = { pendiente: 'pending', confirmado: 'ok', rechazado: 'rejected' };
const proofBadge = (status, who = 'admin') => `<span class="proof-badge ${PROOF_BADGE_CLASS[status] ?? ''}">${esc(proofStatusLabel(status, who))}</span>`;

// Miniatura: botón real que abre el visor grande. La imagen se carga al entrar en pantalla (ver hydrateThumbs).
const proofThumbHtml = (p) => `<button type="button" class="proof-thumb-btn" data-proof-view="${p.id}" aria-label="Ver imagen grande${p.payerName ? ` de ${esc(p.payerName)}` : ''}"><img class="proof-thumb-img" data-thumb="${p.id}" alt="" width="72" height="90"></button>`;

// Título del visor: pagador y monto si existe; si no, "Comprobante".
const viewerItem = (p, ctx) => {
  const parts = [proofLabel(p.id), p.payerName, p.amountCents === null || p.amountCents === undefined ? '' : formatUsd(p.amountCents)].filter(Boolean);
  return { title: parts.length ? parts.join(' · ') : 'Comprobante', path: ctx.imagePath(p), headers: ctx.auth };
};

// Miniaturas: se piden con la misma autorización (blob) cuando entran en pantalla. Sus URL se revocan con las demás.
function hydrateThumbs(root, proofs, ctx) {
  const load = async (img) => {
    const p = proofs.find((x) => x.id === +img.dataset.thumb);
    if (!p) return;
    const res = await fetch(ctx.imagePath(p), { headers: ctx.auth });
    if (!res.ok || !img.isConnected) return;
    const url = URL.createObjectURL(await res.blob());
    proofUrls.add(url);
    img.src = url;
  };
  const imgs = root.querySelectorAll('img[data-thumb]');
  if (!('IntersectionObserver' in window)) return imgs.forEach(load);
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    io.unobserve(en.target);
    load(en.target);
  }), { rootMargin: '160px' });
  imgs.forEach((img) => io.observe(img));
}

// Visor de comprobantes: imagen grande en un diálogo centrado. items: [{ title, path, headers }].
// La imagen se pide con la misma autorización que ya usa la app (blob); no hay rutas públicas nuevas.
const viewer = $('#img-viewer');
const viewerImg = $('#img-viewer-img');
const viewerTitle = $('#img-viewer-title');
const viewerClose = $('#img-viewer-close');
const viewerStatus = $('#img-viewer-status');
const viewerNavBox = $('#img-viewer-nav');
const viewerPrev = $('#img-viewer-prev');
const viewerNext = $('#img-viewer-next');
const viewerCount = $('#img-viewer-count');
let viewerItems = [];
let viewerIndex = 0;
let viewerReturn = null;
let viewerUrl = null;
let viewerSeq = 0; // descarta respuestas de imágenes que ya no se muestran

function releaseViewerUrl() {
  if (viewerUrl) { URL.revokeObjectURL(viewerUrl); proofUrls.delete(viewerUrl); viewerUrl = null; }
}
async function showViewerItem(i) {
  const nav = viewerNav(i, viewerItems.length);
  const item = viewerItems[nav.index];
  if (!item) return;
  viewerIndex = nav.index;
  const seq = ++viewerSeq;
  viewerTitle.textContent = item.title;
  viewerCount.textContent = nav.count;
  viewerNavBox.hidden = !nav.visible;
  viewerPrev.disabled = nav.prevDisabled;
  viewerNext.disabled = nav.nextDisabled;
  releaseViewerUrl();
  viewerImg.removeAttribute('src');
  viewerImg.alt = '';
  viewerStatus.textContent = 'Cargando imagen…';
  const res = await fetch(item.path, { headers: item.headers });
  if (seq !== viewerSeq) return;
  if (!res.ok) { viewerStatus.textContent = 'No se pudo abrir la imagen.'; return; }
  const url = URL.createObjectURL(await res.blob());
  if (seq !== viewerSeq) { URL.revokeObjectURL(url); return; }
  viewerUrl = url;
  proofUrls.add(url);
  viewerStatus.textContent = '';
  viewerImg.src = url;
  viewerImg.alt = item.title;
}
// Navegadores sin <dialog> (p. ej., iOS anterior a 15.4): la imagen se abre en una pestaña, con la misma autorización (blob).
// window.open va antes de cualquier await para que el navegador no lo bloquee.
async function openImageInTab(item) {
  const tab = window.open('', '_blank');
  if (!tab) { alert('El navegador bloqueó la ventana. Permite las ventanas emergentes de este sitio e inténtalo de nuevo.'); return; }
  tab.opener = null;
  const res = await fetch(item.path, { headers: item.headers });
  if (!res.ok) { tab.close(); alert('No se pudo abrir la imagen. Inténtalo de nuevo.'); return; }
  const url = URL.createObjectURL(await res.blob());
  tab.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function openImageViewer(items, index, returnEl) {
  if (!items.length) return;
  const at = Math.min(Math.max(index, 0), items.length - 1);
  if (typeof viewer.showModal !== 'function') return openImageInTab(items[at]);
  viewerItems = items;
  viewerReturn = returnEl ?? document.activeElement;
  if (!viewer.open) viewer.showModal();
  showViewerItem(index);
  viewerClose.focus(); // foco inicial en Cerrar
}
function closeImageViewer() {
  if (viewer.open) viewer.close();
}
viewer.addEventListener('close', () => {
  viewerSeq++;
  releaseViewerUrl();
  viewerImg.removeAttribute('src');
  viewerItems = [];
  if (viewerReturn?.isConnected) viewerReturn.focus();
  viewerReturn = null;
});
// Clic en el fondo (fuera del contenido) cierra. Escape lo cierra el navegador.
viewer.addEventListener('click', (e) => { if (e.target === viewer) closeImageViewer(); });
viewerClose.onclick = closeImageViewer;
viewerPrev.onclick = () => showViewerItem(viewerIndex - 1);
viewerNext.onclick = () => showViewerItem(viewerIndex + 1);
viewer.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' && !viewerPrev.disabled) { e.preventDefault(); showViewerItem(viewerIndex - 1); }
  if (e.key === 'ArrowRight' && !viewerNext.disabled) { e.preventDefault(); showViewerItem(viewerIndex + 1); }
});

// Lista de comprobantes de Mi ficha: ver la imagen (miniatura o botón) en el visor. El anterior/siguiente recorre la lista.
// ctx: { auth, imagePath(p), reload() }
function wireProofList(root, proofs, ctx) {
  root.querySelectorAll('[data-proof-view]').forEach((b) => (b.onclick = () => {
    const idx = proofs.findIndex((p) => p.id === +b.dataset.proofView);
    openImageViewer(proofs.map((p) => viewerItem(p, ctx)), idx, b);
  }));
  hydrateThumbs(root, proofs, ctx);
}

// Estado de la última carga de administración: lo usa el diálogo Pago sin volver a pedir datos.
let adminState = { key: null, guests: [], proofs: [] };

const adminCtx = (key) => ({
  auth: authHeader(key),
  imagePath: (p) => `/api/admin/payment-proofs/${p.id}/image`,
  act: (method, path, body) => api(path, { method, headers: body ? jsonHeaders(authHeader(key)) : authHeader(key), body: body ? JSON.stringify(body) : undefined }),
  assign: (p, alias, cents) => api(`/api/admin/payment-proofs/${p.id}/allocations`, { method: 'POST', headers: jsonHeaders(authHeader(key)), body: JSON.stringify({ guestAlias: alias, amountCents: cents }) }),
  reload: () => reloadAdmin(),
});

// Diálogo "Asignación y pago" (desde el ⋮, con la persona preseleccionada). Registra un pago:
// - Con comprobante (imagen): se sube con su monto, fecha y referencia, y se asigna a una o varias personas.
// - Sin comprobante: no hay a quién asignar; se suma el monto al pago manual de la persona (saldo).
const payAssign = $('#pay-assign');
const payAssignBody = $('#pay-assign-body');
let payAssignAlias = null;
let payAssignReturn = null;
let payAssignBusy = false;

function closePayAssign() {
  if (payAssignBusy) return; // mientras se guarda, no se cierra
  if (payAssign.open) payAssign.close();
  else payAssignAlias = null;
}
function openPayAssign(alias, returnEl) {
  const g = adminState.guests.find((x) => x.alias === alias);
  if (!g || !adminState.key) return;
  payAssignAlias = alias;
  payAssignReturn = returnEl ?? document.activeElement;
  const key = adminState.key;
  const owed = owedCents(g.balanceCents);
  const owedBy = Object.fromEntries(adminState.guests.map((x) => [x.alias, owedCents(x.balanceCents)]));
  const people = adminState.guests.filter((x) => owedCents(x.balanceCents) > 0);
  const personOpts = (sel) => people.map((x) => `<option value="${esc(x.alias)}"${x.alias === sel ? ' selected' : ''}>${esc(x.fullName)} (${esc(x.alias)}) · debe ${esc(formatUsd(owedCents(x.balanceCents)))}</option>`).join('');
  const history = proofsForReview(alias);
  $('#pay-assign-title').textContent = `Asignación y pago · ${g.fullName}`;
  payAssignBody.innerHTML = `
    <form id="pa-form" class="pay-assign-form" novalidate>
      <div class="dlg-body pay-assign-col">
        <p class="pay-assign-summary">Saldo: <b>${esc(saldoLabel(g.balanceCents))}</b></p>
        ${history.length
          ? `<ul class="pay-assign-history" aria-label="Comprobantes de esta persona">${history.map((p) => `<li><b>${esc(proofLabel(p.id))}</b> · ${esc(proofStatusLabel(p.status))} · ${esc(p.amountCents === null ? 'sin monto' : formatUsd(p.amountCents))}</li>`).join('')}</ul>`
          : '<p class="hint">Aún no tiene comprobantes.</p>'}
        <div class="pay-assign-fields">
          <div class="pa-field">
            <label for="pa-amount">Monto del pago (USD)</label>
            <input id="pa-amount" inputmode="decimal" autocomplete="off" value="${owed ? esc(centsToInput(owed)) : ''}">
          </div>
          <div class="pa-field">
            <label for="pa-date">Fecha del pago (opcional)</label>
            <input id="pa-date" type="date" value="${todayInGuayaquil()}">
          </div>
          <div class="pa-field">
            <label for="pa-ref">Referencia (opcional)</label>
            <input id="pa-ref" maxlength="60" autocomplete="off">
            <p class="hint pa-help" id="pa-nohint">Sin comprobante solo se suma el monto al saldo.</p>
          </div>
          <div class="pa-field">
            <span class="pa-label" id="pa-zone-label">Comprobante (opcional)</span>
            <div id="pa-zone-wrap" aria-labelledby="pa-zone-label">${proofUploadHtml('pa', { bare: true })}</div>
          </div>
        </div>
        <section class="pay-assign-split" id="pa-split" aria-labelledby="pa-split-title" hidden>
          <h4 id="pa-split-title">Asignar a personas</h4>
          <p class="hint" id="pa-unalloc" aria-live="polite"></p>
          <div id="pa-rows"></div>
          <div class="actions"><button type="button" class="btn secondary" id="pa-add">Agregar persona</button></div>
        </section>
        <p class="form-error" id="pa-error" aria-live="polite"></p>
      </div>
      <div class="dlg-foot pay-assign-foot">
        <button type="button" class="btn secondary" id="pa-cancel">Cancelar</button>
        <button type="submit" class="btn" id="pa-save">Guardar</button>
      </div>
    </form>`;

  const amountEl = payAssignBody.querySelector('#pa-amount');
  const rowsEl = payAssignBody.querySelector('#pa-rows');
  const splitEl = payAssignBody.querySelector('#pa-split');
  const errEl = payAssignBody.querySelector('#pa-error');
  const saveBtn = payAssignBody.querySelector('#pa-save');
  let rowSeq = 0;
  const sumRows = () => [...rowsEl.querySelectorAll('.pa-row')].reduce((s, r) => s + (parseUsdToCents(r.querySelector('input').value) ?? 0), 0);
  const updateUnalloc = () => {
    const amount = parseUsdToCents(amountEl.value);
    const text = payAssignBody.querySelector('#pa-unalloc');
    if (amount === null) return (text.textContent = 'Escribe un monto válido para ver lo que queda sin asignar.');
    const left = amount - sumRows();
    text.textContent = left >= 0 ? `Sin asignar: ${formatUsd(left)}` : `Las asignaciones superan el monto por ${formatUsd(-left)}.`;
  };
  const addRow = (sel, cents) => {
    const id = ++rowSeq;
    rowsEl.insertAdjacentHTML('beforeend', `<div class="pa-row">
      <div><label for="pa-who-${id}">Persona</label><select id="pa-who-${id}">${personOpts(sel)}</select></div>
      <div><label for="pa-cents-${id}">Monto (USD)</label><input id="pa-cents-${id}" inputmode="decimal" autocomplete="off" value="${cents ? esc(centsToInput(cents)) : ''}"></div>
      <button type="button" class="btn secondary" data-row-del="${id}" aria-label="Quitar esta persona de la asignación">Quitar</button>
    </div>`);
    updateUnalloc();
  };
  const updateSplit = (image) => {
    splitEl.hidden = !image;
    payAssignBody.querySelector('#pa-nohint').hidden = Boolean(image);
    if (image && !rowsEl.children.length && owed > 0) {
      const amount = parseUsdToCents(amountEl.value) ?? owed;
      addRow(alias, Math.min(amount, owed)); // por defecto, la persona del menú por lo que debe (sin pasar del monto)
    }
    updateUnalloc();
  };
  const zone = wireProofUpload(payAssignBody.querySelector('#pa-zone-wrap'), 'pa', { onChange: updateSplit });
  amountEl.oninput = updateUnalloc;
  payAssignBody.querySelector('#pa-add').onclick = () => addRow('', 0);
  rowsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-row-del]');
    if (b) { b.closest('.pa-row').remove(); updateUnalloc(); }
  });
  payAssignBody.querySelector('#pa-cancel').onclick = closePayAssign;

  payAssignBody.querySelector('#pa-form').onsubmit = async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    const amountCents = parseUsdToCents(amountEl.value);
    const image = zone.getImage();
    const paidOn = payAssignBody.querySelector('#pa-date').value || null;
    const reference = payAssignBody.querySelector('#pa-ref').value.trim() || null;
    const rows = image ? [...rowsEl.querySelectorAll('.pa-row')].map((r) => ({
      alias: r.querySelector('select').value,
      cents: parseUsdToCents(r.querySelector('input').value),
    })) : [];
    const check = validatePayment({ amountCents, hasImage: Boolean(image), rows, owedByAlias: owedBy });
    if (check.error) { errEl.textContent = check.error; return; }

    payAssignBusy = true;
    saveBtn.disabled = true;
    saveBtn.setAttribute('aria-busy', 'true');
    saveBtn.textContent = 'Guardando…';
    const done = (text) => {
      payAssignBusy = false;
      proofFlash = text;
    };
    try {
      if (image) {
        // 1) Subir el comprobante con su monto, fecha y referencia, ligado a la persona. 2) Asignar fila por fila.
        const up = await uploadProofRequest('/api/admin/payment-proofs', authHeader(key), image, { payer: g.fullName, amountCents, paidOn, reference, guestAlias: alias });
        if (!up.ok) throw new Error(up.message);
        const id = up.data.id;
        const failed = [];
        for (const r of rows) {
          const who = adminState.guests.find((x) => x.alias === r.alias)?.fullName ?? r.alias;
          const res = await adminCtx(key).assign({ id }, r.alias, r.cents);
          if (!res.ok) failed.push(`${who}: ${allocErrorText(res)}`);
        }
        const left = amountCents - rows.reduce((s, r) => s + r.cents, 0);
        done(failed.length
          ? `${proofLabel(id)} guardado, pero no se pudo asignar a ${failed.join('; ')}.`
          : `${proofLabel(id)} guardado${rows.length ? ` y asignado a ${rows.length} ${rows.length === 1 ? 'persona' : 'personas'}` : ''}: ${formatUsd(amountCents)}.${left > 0 ? ` Sin asignar: ${formatUsd(left)}.` : ''}`);
      } else {
        // Sin comprobante: se suma el monto al pago manual (paid_cents), que ya cuenta en el saldo.
        const total = manualPaymentTotal(g.manualPaidCents, amountCents);
        if (total === null) throw new Error('El pago supera el tope de $10.000 en total.');
        const res = await api(`/api/admin/guests/${alias}/payment`, { method: 'PUT', headers: jsonHeaders(authHeader(key)), body: JSON.stringify({ paidCents: total }) });
        if (!res.ok) throw new Error('No se pudo registrar el pago. Inténtalo de nuevo.');
        done(`Pago de ${formatUsd(amountCents)} registrado en el saldo de ${g.fullName}.`);
      }
      if (payAssign.open) payAssign.close();
      await reloadAdmin(g.fullName);
    } catch (err) {
      // Error antes de terminar: el diálogo sigue abierto para corregirlo (si el comprobante ya se subió, se avisa).
      payAssignBusy = false;
      saveBtn.disabled = false;
      saveBtn.removeAttribute('aria-busy');
      saveBtn.textContent = 'Guardar';
      errEl.textContent = err?.message ?? 'No se pudo guardar. Inténtalo de nuevo.';
    }
  };

  if (!payAssign.open) payAssign.showModal();
  payAssignBody.querySelector('#pa-amount').focus(); // foco inicial en el monto
}
payAssign.addEventListener('close', () => {
  payAssignAlias = null;
  payAssignBody.innerHTML = '';
  if (payAssignReturn?.isConnected) payAssignReturn.focus();
  payAssignReturn = null;
});
payAssign.addEventListener('click', (e) => { if (e.target === payAssign) closePayAssign(); });
payAssign.addEventListener('cancel', (e) => { if (payAssignBusy) e.preventDefault(); });
$('#pay-assign-close').onclick = closePayAssign;

// Confirmación propia para borrar o rechazar (todos los borrados pasan por aquí). Nunca ejecuta la acción sin pulsar
// el botón de confirmar. onConfirm() → { ok, message }; si ok, se cierra y corre onDone(); si no, el error queda dentro.
const actDialog = $('#act-confirm');
const actTitle = $('#act-confirm-title');
const actMsg = $('#act-confirm-msg');
const actError = $('#act-confirm-error');
const actOk = $('#act-confirm-ok');
const actCancel = $('#act-confirm-cancel');
let actRun = null;
let actReturn = null;
let actBusy = false;

function confirmAction({ title, message, confirmLabel = 'Eliminar', onConfirm, onDone }) {
  actRun = { confirmLabel, onConfirm, onDone };
  actReturn = document.activeElement;
  actTitle.textContent = title;
  actMsg.textContent = message;
  actError.textContent = '';
  actOk.textContent = confirmLabel;
  actOk.disabled = false;
  actOk.removeAttribute('aria-busy');
  actCancel.disabled = false;
  if (!actDialog.open) actDialog.showModal();
  actCancel.focus(); // foco inicial en la acción segura
}
function closeConfirmAction() {
  if (actBusy) return; // mientras se ejecuta, no se cierra
  if (actDialog.open) actDialog.close();
}
actCancel.onclick = closeConfirmAction;
actDialog.addEventListener('click', (e) => { if (e.target === actDialog) closeConfirmAction(); });
// Escape con la confirmación abierta: se atiende en captura de teclado, antes del cierre nativo. Así solo se cierra ella
// (Chromium envía el cancel a todos los diálogos abiertos y no siempre permite cancelarlo). Ocupado → no se cierra.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !actDialog.open) return;
  e.preventDefault();
  closeConfirmAction();
}, true);
actDialog.addEventListener('cancel', (e) => { e.preventDefault(); closeConfirmAction(); }); // respaldo por si llega el evento nativo
actDialog.addEventListener('close', () => {
  actRun = null;
  if (actReturn?.isConnected) actReturn.focus();
  actReturn = null;
});
actOk.onclick = async () => {
  if (!actRun || actBusy) return;
  const { confirmLabel, onConfirm, onDone } = actRun;
  actBusy = true;
  actOk.disabled = true;
  actOk.setAttribute('aria-busy', 'true');
  actOk.textContent = 'Procesando…';
  actCancel.disabled = true;
  let result;
  try {
    result = await onConfirm();
  } catch {
    result = { ok: false, message: 'Revisa tu conexión e inténtalo de nuevo.' };
  }
  actBusy = false;
  const outcome = confirmOutcome(result);
  if (outcome.close) {
    if (actDialog.open) actDialog.close();
    await onDone?.();
    return;
  }
  actError.textContent = outcome.message;
  actOk.disabled = false;
  actOk.removeAttribute('aria-busy');
  actOk.textContent = confirmLabel;
  actCancel.disabled = false;
  actOk.focus();
};
// Resultado de una llamada a la API para confirmAction: ok, o el mensaje del servidor (409, etc.) o uno genérico.
const resultOf = (r, fallback) => ({ ok: r.ok, message: r.ok ? '' : (r.data?.message ?? fallback) });

// Comprobantes de una persona para revisar: los que subió o los asignados a ella, sin rechazados. Pendientes primero.
function proofsForReview(alias) {
  const rank = { pendiente: 0, confirmado: 1 };
  return (adminState.proofs ?? [])
    .filter((p) => p.status !== 'rechazado' && (p.uploadedByAlias === alias || p.payerAlias === alias || p.allocations.some((a) => a.guestAlias === alias)))
    .sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2));
}

// Diálogo "Ver comprobante": revisar un comprobante (imagen, datos, saldo) y actuar: confirmar, rechazar o eliminar.
const review = $('#review');
const reviewBody = $('#review-body');
let reviewAlias = null;
let reviewProofId = null;
let reviewFlash = ''; // aviso breve dentro del diálogo tras asignar o quitar
let reviewReturn = null;
let reviewUrl = null;
let reviewUrlFor = null; // id del comprobante cuya imagen está en reviewUrl
let reviewSeq = 0;

function releaseReviewUrl() {
  if (reviewUrl) { URL.revokeObjectURL(reviewUrl); proofUrls.delete(reviewUrl); }
  reviewUrl = null;
  reviewUrlFor = null;
}
function closeReview() {
  if (review.open) review.close();
  else reviewAlias = null;
}
function openReview(alias, returnEl) {
  const list = proofsForReview(alias);
  if (!list.length || !adminState.key) return;
  reviewAlias = alias;
  reviewProofId = list[0].id;
  reviewReturn = returnEl ?? document.activeElement;
  // Primero abrir y luego pintar: la carga de la imagen solo es válida con el diálogo abierto.
  if (!review.open) review.showModal();
  renderReview();
  // Foco inicial: el primer control útil del diálogo (navegación, campos o acciones).
  if (review.open) reviewBody.querySelector('input, button:not([disabled])')?.focus();
}
review.addEventListener('close', () => {
  reviewSeq++;
  releaseReviewUrl();
  reviewAlias = null;
  reviewBody.innerHTML = '';
  if (reviewReturn?.isConnected) reviewReturn.focus();
  reviewReturn = null;
});
review.addEventListener('click', (e) => { if (e.target === review) closeReview(); });
$('#review-close').onclick = closeReview;

// Carga la imagen del comprobante con la misma autorización de siempre; si ya está cargada, la reutiliza.
async function loadReviewImage(p, img, status) {
  const seq = ++reviewSeq;
  if (reviewUrlFor === p.id && reviewUrl) { img.src = reviewUrl; status.textContent = ''; return; }
  releaseReviewUrl();
  img.removeAttribute('src');
  status.textContent = 'Cargando imagen…';
  const res = await fetch(`/api/admin/payment-proofs/${p.id}/image`, { headers: authHeader(adminState.key) });
  if (seq !== reviewSeq || !review.open) return;
  if (!res.ok) { status.textContent = 'No se pudo abrir la imagen.'; return; }
  const url = URL.createObjectURL(await res.blob());
  if (seq !== reviewSeq) { URL.revokeObjectURL(url); return; }
  reviewUrl = url;
  reviewUrlFor = p.id;
  proofUrls.add(url);
  img.src = url;
  status.textContent = '';
}

function renderReview() {
  const { key, guests } = adminState;
  const g = guests.find((x) => x.alias === reviewAlias);
  const list = reviewAlias ? proofsForReview(reviewAlias) : [];
  if (!g || !key || !list.length) return closeReview();
  const idx = Math.max(0, list.findIndex((p) => p.id === reviewProofId));
  const p = list[idx];
  reviewProofId = p.id;
  const nav = viewerNav(idx, list.length);
  const actions = proofActions(p.status, 'admin');
  const canConfirm = canConfirmProof(p.amountCents);
  const needsData = actions.includes('confirm') && !canConfirm;
  // Asignación: solo con monto y sin rechazar. Sin asignar = monto − lo ya asignado; personas = con saldo y no asignadas aquí.
  const flash = reviewFlash;
  reviewFlash = '';
  const canAssignHere = p.amountCents !== null && p.status !== 'rechazado';
  const unalloc = p.unallocatedCents ?? 0;
  const people = assignableGuests(guests, p.allocations);
  const assignSection = `<section class="review-assign" aria-labelledby="review-assign-title">
          <h4 id="review-assign-title">Asignar a personas</h4>
          ${p.allocations.length
            ? `<ul class="review-alloc-list">${p.allocations.map((a) => `<li><span>${esc(a.guestName)} <small>${esc(a.guestAlias)}</small> · <b>${esc(formatUsd(a.amountCents))}</b></span><button type="button" class="btn secondary" data-alloc-del="${a.id}" aria-label="Quitar a ${esc(a.guestName)} de este comprobante">Quitar</button></li>`).join('')}</ul>`
            : '<p class="hint">Todavía no está asignado a nadie.</p>'}
          ${!canAssignHere ? (p.status === 'rechazado' ? '' : '<p class="hint">Completa el monto para poder asignarlo.</p>') : `
            <p class="hint">${unalloc > 0 ? `Sin asignar: <b>${esc(formatUsd(unalloc))}</b>` : 'Todo el monto está asignado.'}</p>
            ${unalloc > 0 && people.length ? `<form id="review-assign-form" novalidate>
              <label for="ra-who">Persona</label>
              <select id="ra-who">${people.map((x) => `<option value="${esc(x.alias)}" data-owed="${owedCents(x.balanceCents)}">${esc(x.fullName)} (${esc(x.alias)}) · debe ${esc(formatUsd(owedCents(x.balanceCents)))}</option>`).join('')}</select>
              <label for="ra-amt">Monto (USD)</label>
              <input id="ra-amt" inputmode="decimal" autocomplete="off">
              <p class="form-error" data-assign-error role="alert"></p>
              <div class="actions"><button class="btn" type="submit">Asignar</button></div>
            </form>` : (unalloc > 0 ? '<p class="hint">No hay personas con saldo pendiente para asignar.</p>' : '')}`}
        </section>`;
  const badgeClass = { pendiente: 'pending', confirmado: 'ok', rechazado: 'rejected' }[p.status] ?? '';
  $('#review-title').textContent = g.fullName;
  reviewBody.innerHTML = `
    <div class="review-grid">
      <div class="review-stage">
        <nav class="review-nav" aria-label="Comprobantes de ${esc(g.fullName)}"${nav.visible ? '' : ' hidden'}>
          <button type="button" class="btn secondary" data-review-prev${nav.prevDisabled ? ' disabled' : ''} aria-label="Comprobante anterior">&lsaquo; Anterior</button>
          <span aria-live="polite">${esc(nav.count)}</span>
          <button type="button" class="btn secondary" data-review-next${nav.nextDisabled ? ' disabled' : ''} aria-label="Comprobante siguiente">Siguiente &rsaquo;</button>
        </nav>
        <p class="form-error" data-review-status role="status" aria-live="polite"></p>
        <img class="review-img" id="review-img" alt="Imagen del comprobante de ${esc(p.payerName)}">
      </div>
      <div class="review-side">
        ${flash ? `<p class="notice" role="status" aria-live="polite">${esc(flash)}</p>` : ''}
        <dl class="review-data">
          <dt>Identificador</dt><dd>${esc(proofLabel(p.id))}</dd>
          <dt>Estado</dt><dd><span class="proof-badge ${badgeClass}">${esc(proofStatusLabel(p.status))}</span></dd>
          <dt>Pagador</dt><dd>${esc(p.payerName)}</dd>
          <dt>Monto</dt><dd>${p.amountCents === null ? 'Sin monto' : esc(formatUsd(p.amountCents))}</dd>
          ${p.paidOn ? `<dt>Fecha</dt><dd>${esc(p.paidOn)}</dd>` : ''}
          ${p.reference ? `<dt>Referencia</dt><dd>${esc(p.reference)}</dd>` : ''}
          <dt>Saldo de la persona</dt><dd>${esc(saldoLabel(g.balanceCents))}</dd>
        </dl>
        ${needsData ? `<form class="review-edit" id="review-edit" novalidate>
          <p class="hint">Completa los datos del pago para poder confirmarlo.</p>
          <label for="rv-payer">Quién pagó</label>
          <input id="rv-payer" maxlength="80" autocomplete="off" value="${esc(p.payerName)}">
          <label for="rv-amount">Monto (USD)</label>
          <input id="rv-amount" inputmode="decimal" autocomplete="off">
          <label for="rv-date">Fecha del pago (opcional)</label>
          <input id="rv-date" type="date" value="${esc(p.paidOn ?? '')}">
          <label for="rv-ref">Referencia (opcional)</label>
          <input id="rv-ref" maxlength="60" autocomplete="off" value="${esc(p.reference ?? '')}">
          <div class="actions"><button class="btn secondary" type="submit">Guardar datos</button></div>
        </form>` : ''}
        <div class="actions review-actions">
          ${actions.includes('confirm') ? `<button type="button" class="btn" data-review-confirm${canConfirm ? '' : ' disabled aria-describedby="review-nomonto"'}>Confirmar</button>` : ''}
          ${actions.includes('reject') ? '<button type="button" class="btn secondary" data-review-reject>Rechazar</button>' : ''}
          ${actions.includes('delete') ? '<button type="button" class="btn secondary admin-danger-btn" data-review-del>Eliminar</button>' : ''}
        </div>
        ${needsData ? '<p class="hint" id="review-nomonto">Sin monto no se puede confirmar.</p>' : ''}
        ${assignSection}
        <p class="form-error" data-review-error role="alert"></p>
      </div>
    </div>`;

  const fail = (msg) => { reviewBody.querySelector('[data-review-error]').textContent = msg; };
  const go = (delta) => { reviewProofId = list[idx + delta].id; renderReview(); };
  const prev = reviewBody.querySelector('[data-review-prev]');
  const next = reviewBody.querySelector('[data-review-next]');
  if (prev) prev.onclick = () => go(-1);
  if (next) next.onclick = () => go(1);
  loadReviewImage(p, reviewBody.querySelector('#review-img'), reviewBody.querySelector('[data-review-status]'));

  const form = reviewBody.querySelector('#review-edit');
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const amountCents = parseUsdToCents(form.querySelector('#rv-amount').value);
      const payer = form.querySelector('#rv-payer').value.trim();
      const paidOn = form.querySelector('#rv-date').value || null;
      const reference = form.querySelector('#rv-ref').value.trim() || null;
      const errors = proofFormErrors({ payer, amountCents, paidOn, reference });
      if (Object.keys(errors).length) return fail(Object.values(errors).join(' '));
      const r = await adminCtx(key).act('PATCH', `/api/admin/payment-proofs/${p.id}`, { payerName: payer, amountCents, paidOn, reference });
      if (!r.ok) return fail(allocErrorText(r));
      await reloadAdmin(); // vuelve a pintar el diálogo con el monto ya guardado
    };
  }
  const act = async (method, path, done) => {
    const r = await adminCtx(key).act(method, path);
    if (!r.ok) return fail(method === 'DELETE' ? 'No se pudo eliminar el comprobante.' : 'No se pudo completar la acción. Inténtalo de nuevo.');
    closeReview();
    proofFlash = done;
    await reloadAdmin(g.fullName);
  };
  const confirmBtn = reviewBody.querySelector('[data-review-confirm]');
  if (confirmBtn) confirmBtn.onclick = () => act('POST', `/api/admin/payment-proofs/${p.id}/confirm`, 'Comprobante confirmado.');
  // Rechazar y eliminar pasan por la confirmación propia; la acción solo corre al pulsar su botón dentro de ella.
  const reviewAction = (title, message, label, method, path, done) => confirmAction({
    title,
    message,
    confirmLabel: label,
    onConfirm: async () => resultOf(await adminCtx(key).act(method, path), 'No se pudo completar la acción. Inténtalo de nuevo.'),
    onDone: async () => { closeReview(); proofFlash = done; await reloadAdmin(g.fullName); },
  });
  const rejectBtn = reviewBody.querySelector('[data-review-reject]');
  if (rejectBtn) rejectBtn.onclick = () => reviewAction('¿Rechazar comprobante?', 'No contará para el pago. La imagen se conserva para auditoría.', 'Rechazar', 'POST', `/api/admin/payment-proofs/${p.id}/reject`, 'Comprobante rechazado.');
  const delBtn = reviewBody.querySelector('[data-review-del]');
  if (delBtn) delBtn.onclick = () => reviewAction('¿Eliminar comprobante?', 'Se quitará la imagen y sus asignaciones. No se puede recuperar.', 'Eliminar', 'DELETE', `/api/admin/payment-proofs/${p.id}`, 'Comprobante eliminado.');

  // Asignar: mismas validaciones de antes (monto ≤ sin asignar, ≤ lo que debe). El servidor vuelve a validarlas.
  const af = reviewBody.querySelector('#review-assign-form');
  if (af) {
    const sel = af.querySelector('#ra-who');
    const amt = af.querySelector('#ra-amt');
    const err = af.querySelector('[data-assign-error]');
    const suggest = () => (amt.value = centsToInput(defaultAllocationCents(unalloc, +sel.selectedOptions[0].dataset.owed)));
    sel.onchange = suggest;
    suggest();
    af.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      const cents = parseUsdToCents(amt.value);
      const msg = allocationError(cents ?? NaN, { unallocated: unalloc, owed: +sel.selectedOptions[0].dataset.owed });
      if (msg) { err.textContent = msg; return; }
      const r = await adminCtx(key).assign(p, sel.value, cents);
      if (!r.ok) { err.textContent = allocErrorText(r); return; }
      reviewFlash = `Asignado: ${formatUsd(cents)}.`;
      await reloadAdmin();
      reviewBody.querySelector('#ra-who')?.focus(); // para asignar a otra persona sin volver a buscar el control
    };
  }
  reviewBody.querySelectorAll('[data-alloc-del]').forEach((b) => (b.onclick = async () => {
    const r = await adminCtx(key).act('DELETE', `/api/admin/payment-allocations/${b.dataset.allocDel}`);
    if (!r.ok) return fail('No se pudo quitar la asignación. Inténtalo de nuevo.');
    reviewFlash = 'Asignación quitada.';
    await reloadAdmin();
  }));
}

// Tras recargar la administración, el ⋮ original ya no existe: el foco vuelve al ⋮ de esa persona en la vista nueva.
function focusMenuOf(fullName) {
  const t = [...document.querySelectorAll('#admin-list .admin-kebab')]
    .filter((b) => b.offsetParent !== null)
    .find((b) => b.getAttribute('aria-label')?.startsWith(`Opciones de ${fullName}`));
  t?.focus();
}

// El foco pendiente se aplica en cada pintado de la lista (drawList) durante un instante, así un repintado posterior no lo pierde.
let focusAfterRender = null;
async function reloadAdmin(focusName = null) {
  releaseReviewUrl(); // renderAdmin revoca todas las URL de imagen: la del diálogo de revisión se vuelve a pedir
  if (focusName) {
    focusAfterRender = focusName;
    setTimeout(() => { focusAfterRender = null; }, 800);
  }
  await renderAdmin();
  if (reviewAlias) renderReview();
}

// Mi ficha: solo subir la imagen, ver el estado y ver la imagen propia. Sin montos, fechas, referencias ni asignaciones.
async function loadMyProofs(alias, token) {
  const box = $('#my-proofs');
  if (!box) return;
  const reload = () => loadMyProofs(alias, token);
  const k = encodeURIComponent(token);
  const res = await api(`/api/guests/${alias}/payment-proofs?k=${k}`);
  if (!res.ok) {
    box.innerHTML = '<h3 id="my-proofs-title">Mis comprobantes de pago</h3><p class="form-error">No pudimos cargar tus comprobantes. Recarga la página.</p>';
    return;
  }
  const { proofs, uploadsLeft } = res.data;
  const item = (p) => `<li class="proof-item" data-proof-id="${p.id}">
    <div class="proof-row">
      ${proofThumbHtml(p)}
      <div class="proof-body">
        <div class="proof-head"><div><h4>${esc(proofLabel(p.id))}</h4><small>Subido ${esc(fmtDate(p.createdAt))}</small></div>${proofBadge(p.status, 'guest')}</div>
        <div class="actions proof-actions"><button type="button" class="btn secondary" data-proof-view="${p.id}">Ver imagen</button>${proofActions(p.status, 'guest').includes('delete') ? `<button type="button" class="btn secondary admin-danger-btn" data-own-del="${p.id}">Eliminar</button>` : ''}</div>
      </div>
    </div>
  </li>`;
  const used = PROOF_MAX_UPLOADS - uploadsLeft;
  box.innerHTML = `<h3 id="my-proofs-title">Mis comprobantes de pago (${used} de ${PROOF_MAX_UPLOADS})</h3>
    ${takeProofFlash()}
    <p class="hint">Sube una captura de tu transferencia. La administración revisa el monto y la fecha, y lo confirma.</p>
    <p class="form-error" data-list-error role="alert"></p>
    <ul class="proof-list">${proofs.map(item).join('') || '<li class="hint">Aún no has subido comprobantes.</li>'}</ul>
    ${uploadsLeft > 0 ? `<div class="proof-upload-box">${proofUploadHtml('mine')}</div>` : `<p class="hint">Ya tienes ${PROOF_MAX_UPLOADS} comprobantes en revisión o confirmados.</p>`}`;
  wireProofUpload(box.querySelector('#mine-form'), 'mine', {
    onSubmit: async ({ image }) => {
      const r = await uploadProofRequest(`/api/guests/${alias}/payment-proofs`, {}, image, { k: token });
      if (r.ok) { proofFlash = 'Comprobante enviado. La administración lo revisará.'; await reload(); }
      return r;
    },
  });
  // Ver imagen: solo la propia; el servidor responde 404 para cualquier otra.
  wireProofList(box, proofs, { auth: {}, imagePath: (p) => `${p.imagePath}?k=${k}`, reload });
  // Eliminar: solo los pendientes (el servidor lo valida). Al borrar se libera un cupo y se recarga el contador.
  box.querySelectorAll('[data-own-del]').forEach((b) => (b.onclick = () => confirmAction({
    title: '¿Eliminar comprobante?',
    message: 'Se quitará la imagen y no se puede recuperar. Libera un lugar de tus tres comprobantes.',
    onConfirm: async () => resultOf(await api(`/api/guests/${alias}/payment-proofs/${b.dataset.ownDel}?k=${k}`, { method: 'DELETE' }), 'No se pudo eliminar el comprobante. Inténtalo de nuevo.'),
    onDone: async () => { proofFlash = 'Comprobante eliminado.'; await reload(); },
  })));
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
  revokeProofUrls();
  // La vista necesita la config (proteínas, postres, arroces, ensaladas). Al recargar en #/admin aún no está cargada: se pide junto con la lista.
  // Los comprobantes van aparte: si fallan, la lista de invitados sigue funcionando.
  const [res, proofsRes] = await Promise.all([
    api('/api/admin/guests', { headers: { authorization: `Bearer ${key}` } }),
    api('/api/admin/payment-proofs', { headers: { authorization: `Bearer ${key}` } }),
    loadConfig(),
  ]);
  if (!res.ok) { adminState = { key: null, guests: [], proofs: [] }; sessionStorage.removeItem('adminKey'); return login('Clave incorrecta o no configurada.'); }
  const { guests } = res.data;
  const proofs = proofsRes.ok ? proofsRes.data.proofs : null;
  adminState = { key, guests, proofs: proofs ?? [] };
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
    pagado: formatUsd(g.paidCents), // pago manual + comprobantes confirmados
    saldo: saldoLabel(g.balanceCents),
  });
  // Mismos datos para ambas vistas: tabla y tarjetas usan estos campos (ya escapados para HTML).
  const fields = (g) => {
    const v = values(g);
    return ADMIN_COLS.slice(1).map((c) => [c.label, esc(v[c.key])]);
  };
  // Menú ⋮ de cada invitado: Copiar enlace, Asignación y pago, Ver comprobante (solo si tiene) y Borrar.
  // El punto de alerta va en el ⋮ solo si hay comprobantes subidos pendientes de revisar. Nada por saldo.
  const menu = (i, g) => {
    const alert = reviewAlert(pendingUploadsOf(g.alias, proofs ?? []));
    const label = `Opciones de ${g.fullName}${alert ? `. ${alert.label}` : ''}`;
    const hasProofs = canViewProofs(proofsForReview(g.alias));
    const items = {
      copy: `<button type="button" data-copy="${i}">Copiar enlace</button>`,
      assign: `<button type="button" data-assign-pay="${i}">Asignación y pago</button>`,
      view: `<button type="button" data-view-proofs="${i}">Ver comprobante</button>`,
      delete: `<button type="button" class="admin-danger" data-del="${esc(g.alias)}">Borrar</button>`,
    };
    return `<div class="admin-menu">
      <button type="button" class="admin-kebab admin-menu-trigger" aria-label="${esc(label)}" title="${esc(label)}" aria-expanded="false">${ADMIN_KEBAB_SVG}${alert ? `<span class="review-dot" role="img" aria-label="${esc(alert.label)}" title="${esc(alert.label)}"></span>` : ''}</button>
      <div class="admin-menu-list" hidden>
        ${adminMenuItems(hasProofs).map((k) => items[k]).join('')}
      </div>
    </div>`;
  };
  const actions = (i, g) => menu(i, g);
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
    ${guests.map((g, i) => `<tr><td data-col="nombre">${esc(g.fullName)}<br><small>${esc(g.alias)}</small></td>${fields(g).map(([, v], j) => `<td data-col="${fieldKeys[j]}"${hiddenAttr(fieldKeys[j])}>${v}</td>`).join('')}<td class="admin-actions">${actions(i, g)}</td></tr>`).join('')}
    </tbody></table></div>`;
  const cardsHtml = `<div class="admin-cards">${guests.map((g, i) => `<article class="card admin-guest">
    <div class="admin-guest-head"><div><h3>${esc(g.fullName)}</h3><small>${esc(g.alias)}</small></div>${actions(i, g)}</div>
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
    ${takeProofFlash()}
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
    <div id="admin-link"></div>`;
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
  const removeGuest = (b) => {
    setAdminMenu(b.closest('.admin-menu'), false);
    const nombre = guests.find((x) => x.alias === b.dataset.del)?.fullName ?? b.dataset.del;
    confirmAction({
      title: '¿Borrar invitado?',
      message: `Se quitará a ${nombre} de la lista. No se puede deshacer.`,
      confirmLabel: 'Borrar',
      onConfirm: async () => resultOf(await api(`/api/admin/guests/${b.dataset.del}`, { method: 'DELETE', headers: { authorization: `Bearer ${key}` } }), 'No se pudo borrar. Inténtalo de nuevo.'),
      onDone: () => renderAdmin(),
    });
  };
  // Pinta la lista en la vista pedida y vuelve a enlazar botones de opciones, copiar y borrar (la lista se reemplaza completa).
  const drawList = (mode) => {
    const list = $('#admin-list');
    list.innerHTML = mode === 'cards' ? cardsHtml : tableHtml;
    // El engranaje está en el encabezado de la tabla; en tarjetas (sin encabezado) se muestra en la barra.
    $('#admin-options-slot').innerHTML = mode === 'cards' ? optionsMenu('btn secondary admin-gear') : '';
    list.querySelectorAll('.admin-kebab').forEach(wireAdminTrigger);
    list.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copyLink(b)));
    list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => removeGuest(b)));
    // Opciones del ⋮: el menú se cierra y el diálogo que se abre devuelve el foco al ⋮ al cerrarse.
    const fromMenu = (b, open) => {
      const menu = b.closest('.admin-menu');
      const trigger = menu.querySelector('.admin-menu-trigger');
      setAdminMenu(menu, false);
      open(trigger);
    };
    list.querySelectorAll('[data-view-proofs]').forEach((b) => (b.onclick = () => fromMenu(b, (t) => openReview(guests[+b.dataset.viewProofs].alias, t))));
    list.querySelectorAll('[data-assign-pay]').forEach((b) => (b.onclick = () => fromMenu(b, (t) => openPayAssign(guests[+b.dataset.assignPay].alias, t))));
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
  if (focusAfterRender) focusMenuOf(focusAfterRender);
}

async function render() {
  clearInterval(timer);
  const hash = location.hash.replace(/^#\/?/, '');
  const [route, ...rest] = hash.split('/');
  const name = { resultados: 'results', ficha: 'ficha', admin: 'admin' }[route] || 'home';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
  window.scrollTo(0, 0);
  view.classList.remove('ficha-view'); // solo Mi ficha usa espaciado compacto
  currentView = name;
  syncFloatConfirm();
  if (name === 'results') return renderResults();
  if (name === 'ficha') return renderFicha(rest.join('/'));
  if (name === 'admin') return renderAdmin();
  return renderHome();
}
addEventListener('hashchange', render);
render();
