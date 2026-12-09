// Comprobantes de transferencia: reglas puras (sin DOM) para subida, sin asignar y asignaciones.
// Los topes replican los del servidor (src/proofs.ts). Para poder probarlo con node --test.

export const PROOF_MAX_BYTES = 350 * 1024; // tope que acepta el servidor
export const PROOF_TARGET_BYTES = 300 * 1024; // objetivo al comprimir en el navegador
export const PROOF_MAX_WIDTH = 1000; // píxeles de ancho máximo tras redimensionar
export const PROOF_QUALITY_STEPS = [0.7, 0.6, 0.5, 0.4]; // calidad media; baja solo si hace falta
export const PROOF_MAX_UPLOADS = 3; // por invitado
const MAX_CENTS = 1000000;

// ¿Cabe el resultado comprimido en el objetivo de 300 KB?
export const fitsTarget = (bytes) => bytes <= PROOF_TARGET_BYTES;

// 245760 → "240 KB" (siempre al menos 1 KB).
export const sizeLabel = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

// Lo que queda sin asignar de un comprobante. Sin monto (null) no se puede calcular: devuelve null.
export const unallocatedCents = (amountCents, allocations = []) =>
  amountCents === null || amountCents === undefined ? null : amountCents - allocations.reduce((sum, a) => sum + a.amountCents, 0);

// Comprobantes pendientes de revisión de una persona: los que subió ella y los que tienen su nombre como pagador
// (también los solo imagen, ligados por payer_guest_id).
export const pendingUploadsOf = (alias, proofs = []) =>
  proofs.filter((p) => p.status === 'pendiente' && (p.uploadedByAlias === alias || p.payerAlias === alias)).length;

// Punto de alerta en el ⋮: solo si hay al menos un comprobante pendiente de revisar. Nada por saldo.
export function reviewAlert(pendingCount) {
  return pendingCount > 0 ? { label: 'Comprobante subido: revisar en Ver pagos' } : null;
}

// Lo registrado de una persona: comprobantes que subió, que tienen su nombre como pagador, o asignados a ella.
// Pendientes primero, luego confirmados y rechazados (los rechazados se conservan para auditoría).
export function personProofs(alias, proofs = []) {
  const rank = { pendiente: 0, confirmado: 1, rechazado: 2 };
  return proofs
    .filter((p) => p.uploadedByAlias === alias || p.payerAlias === alias || p.allocations.some((a) => a.guestAlias === alias))
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || a.id - b.id);
}

// "Ver pagos" aparece en el ⋮ solo si hay algo registrado: algún comprobante no rechazado o un pago sin comprobante.
export const canViewPayments = (proofs = [], manualPaidCents = 0) =>
  proofs.some((p) => p.status !== 'rechazado') || manualPaidCents > 0;

// Acciones de un comprobante según quién mira. Administración: pendiente → confirmar o rechazar; siempre se puede eliminar.
// Invitado: solo puede borrar mientras esté pendiente.
export function proofActions(status, who = 'admin') {
  if (who === 'guest') return status === 'pendiente' ? ['delete'] : [];
  return status === 'pendiente' ? ['confirm', 'reject', 'delete'] : ['delete'];
}

// Opciones del ⋮ de una persona, en orden: Copiar enlace, Registrar pago (siempre), Ver pagos (si hay algo
// registrado) y Borrar.
export function adminMenuItems(hasPayments) {
  return ['copy', 'assign', ...(hasPayments ? ['view'] : []), 'delete'];
}

// Fecha de hoy en Ecuador (America/Guayaquil) como YYYY-MM-DD, para el input type="date". No usa toISOString(): ese usa UTC
// y a partir de las 19:00 de Guayaquil daría el día siguiente.
export function todayInGuayaquil(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// Identificador visible de un comprobante: su id de base de datos.
export const proofLabel = (id) => `Comprobante #${id}`;

// Total pagado a mano (paid_cents) después de registrar un pago sin comprobante. null si no cabe en el tope de 10.000 $.
export function manualPaymentTotal(currentPaidCents, amountCents) {
  const total = (currentPaidCents ?? 0) + amountCents;
  return Number.isInteger(amountCents) && amountCents >= 1 && total <= 1000000 ? total : null;
}

// Qué se registra en "Asignación y pago". Ambos son opcionales, pero al menos uno debe venir.
//  - 'none'   : ni imagen ni monto → no se guarda.
//  - 'image'  : solo imagen → comprobante pendiente, sin monto, ligado a la persona.
//  - 'amount' : solo monto → se suma al pago manual de la persona (sin comprobante).
//  - 'both'   : imagen y monto → comprobante con monto (y asignación por ese monto, si hay filas).
export function paymentKind({ hasImage, amountCents }) {
  const hasAmount = Number.isInteger(amountCents);
  if (hasImage && hasAmount) return 'both';
  if (hasImage) return 'image';
  if (hasAmount) return 'amount';
  return 'none';
}

// Mensaje del campo "monto" o de la validación general. null si el pago es válido.
export const PAYMENT_NEEDS_SOMETHING = 'Sube un comprobante o indica el monto.';

// Valida "Asignación y pago". Con imagen y monto, las asignaciones no pueden superar el monto ni la deuda de cada persona.
// Sin monto no hay asignación. rows: [{ alias, cents }]; owedByAlias: { alias: centavos que debe }.
export function validatePayment({ amountCents, hasImage, rows = [], owedByAlias = {} }) {
  const kind = paymentKind({ hasImage, amountCents });
  if (kind === 'none') return { error: PAYMENT_NEEDS_SOMETHING };
  if (amountCents !== null && amountCents !== undefined && (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 1000000)) {
    return { error: 'El monto debe estar entre $0,01 y $10.000,00.' };
  }
  if (kind !== 'both') {
    if (rows.length) return { error: 'Para asignar a personas, indica también el monto del pago.' };
    return { ok: true, kind, unassignedCents: null };
  }
  const seen = new Set();
  let assigned = 0;
  for (const r of rows) {
    if (!Number.isInteger(r.cents) || r.cents < 1) return { error: 'Cada asignación necesita un monto mayor que $0,00.' };
    if (seen.has(r.alias)) return { error: 'Una persona solo puede aparecer una vez en la asignación.' };
    seen.add(r.alias);
    if (r.cents > (owedByAlias[r.alias] ?? 0)) return { error: 'Una asignación supera lo que esa persona aún debe.' };
    assigned += r.cents;
  }
  if (assigned > amountCents) return { error: 'Las asignaciones suman más que el monto del pago.' };
  return { ok: true, kind, unassignedCents: amountCents - assigned };
}

// Resultado de una acción confirmada (borrar, rechazar): el diálogo solo se cierra si salió bien; si no, muestra el mensaje dentro.
export function confirmOutcome(result) {
  if (result?.ok) return { close: true };
  return { close: false, message: result?.message || 'No se pudo completar la acción. Inténtalo de nuevo.' };
}

// Confirmar exige monto: sin monto hay que completar los datos antes.
export const canConfirmProof = (amountCents) => amountCents !== null && amountCents !== undefined;

// Texto del estado. Para la persona, un pendiente es "Enviado"; en administración, "Pendiente" (hay que revisarlo).
const PROOF_STATUS_LABELS = { admin: { pendiente: 'Pendiente', confirmado: 'Confirmado', rechazado: 'Rechazado' }, guest: { pendiente: 'Enviado', confirmado: 'Confirmado', rechazado: 'Rechazado' } };
export const proofStatusLabel = (status, who = 'admin') => PROOF_STATUS_LABELS[who]?.[status] ?? status;

// Lo que una persona aún debe, desde su saldo (positivo = debe). Nunca negativo.
export const owedCents = (balanceCents) => Math.max(0, balanceCents);

// Personas a las que se puede asignar un comprobante: con saldo pendiente y sin asignación ya en ese comprobante.
export function assignableGuests(guests, allocations = []) {
  const taken = new Set(allocations.map((a) => a.guestAlias));
  return guests.filter((g) => owedCents(g.balanceCents) > 0 && !taken.has(g.alias));
}

// Monto que se propone al asignar: lo que queda sin asignar, sin pasar de lo que la persona debe.
export const defaultAllocationCents = (unallocated, owed) => Math.max(0, Math.min(unallocated, owed));

// Mensaje para una asignación; null si es válida. cents viene de parseUsdToCents (null si no es un monto).
export function allocationError(cents, { unallocated, owed }) {
  if (!Number.isInteger(cents) || cents < 1) return 'Escribe un monto válido, mayor que $0,00.';
  if (cents > unallocated) return 'Ese monto supera lo que queda sin asignar en el comprobante.';
  if (cents > owed) return 'Ese monto supera lo que esa persona aún debe.';
  return null;
}

const isIsoDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

// Errores del formulario de subida, por campo. Objeto vacío = válido.
// amountCents viene de parseUsdToCents (null si el monto no es válido).
// Errores de los datos de un pago (los usa la revisión de comprobantes al completar datos). Objeto vacío = válido.
export function proofFormErrors({ payer, amountCents, paidOn, reference } = {}) {
  const errors = {};
  const name = String(payer ?? '').trim();
  if (name.length < 1 || name.length > 80) errors.payer = 'Escribe el nombre de quien pagó (máximo 80 caracteres).';
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > MAX_CENTS) {
    errors.amount = 'Escribe un monto válido, por ejemplo 13,50 (máximo $10.000).';
  }
  if (paidOn && !isIsoDate(paidOn)) errors.paidOn = 'La fecha no es válida.';
  if (reference && String(reference).trim().length > 60) errors.reference = 'La referencia no puede pasar de 60 caracteres.';
  return errors;
}

// Tipos que acepta la subida (los mismos que el servidor).
export const PROOF_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const isAcceptedImageType = (type) => PROOF_ACCEPTED_TYPES.includes(type);
const isImageLike = (type) => /^image\//.test(type ?? '');

// Qué hacer con los archivos del selector o del arrastre: { file } para seguir, { error } con el mensaje
// para la persona, o {} si no llegó nada (p. ej., se canceló el selector).
export function chooseProofFile(files) {
  const list = Array.from(files ?? []);
  if (!list.length) return {};
  const image = list.find((f) => isImageLike(f.type));
  if (!image) return { error: 'Ese archivo no es una imagen. Usa JPG, PNG o WebP.' };
  if (!isAcceptedImageType(image.type)) return { error: 'Ese formato no se acepta. Usa JPG, PNG o WebP.' };
  return { file: image };
}

// Qué hacer con el portapapeles: { file } o { error }. Sin imagen, el mensaje dice que no hay imagen.
export function chooseProofFromClipboard(items) {
  const file = firstImageFromItems(items);
  if (!file) return { error: 'No hay una imagen en el portapapeles. Copia una captura y vuelve a pegar.' };
  if (!isAcceptedImageType(file.type)) return { error: 'Ese formato no se acepta. Usa JPG, PNG o WebP.' };
  return { file };
}

// Navegación del visor: qué mostrar con anterior/siguiente y el contador. index se acota a la lista.
export function viewerNav(index, total) {
  const i = Math.min(Math.max(index, 0), Math.max(total - 1, 0));
  return {
    index: i,
    visible: total > 1,
    prevDisabled: i <= 0,
    nextDisabled: i >= total - 1,
    count: total > 1 ? `${i + 1} de ${total}` : '',
  };
}

// Estado visual de la zona. Prioridad: cargando > vista previa > error > vacía.
export function proofZoneState({ busy = false, hasPreview = false, error = '' } = {}) {
  if (busy) return 'loading';
  if (hasPreview) return 'preview';
  return error ? 'error' : 'empty';
}

// Primera imagen de los items del portapapeles (ClipboardEvent.clipboardData.items). null si no hay imagen.
export function firstImageFromItems(items) {
  for (const item of Array.from(items ?? [])) {
    if (item.kind === 'file' && /^image\//.test(item.type)) {
      const file = item.getAsFile?.();
      if (file) return file;
    }
  }
  return null;
}
