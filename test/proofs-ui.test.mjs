import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROOF_ACCEPTED_TYPES,
  PROOF_MAX_BYTES,
  PAYMENT_NEEDS_SOMETHING,
  PROOF_TARGET_BYTES,
  allocationError,
  chooseProofFile,
  chooseProofFromClipboard,
  isAcceptedImageType,
  paymentKind,
  proofZoneState,
  viewerNav,
  defaultAllocationCents,
  firstImageFromItems,
  fitsTarget,
  owedCents,
  adminMenuItems,
  assignableGuests,
  manualPaymentTotal,
  proofLabel,
  todayInGuayaquil,
  validatePayment,
  canConfirmProof,
  canViewPayments,
  confirmOutcome,
  personProofs,
  pendingUploadsOf,
  proofActions,
  proofFormErrors,
  proofStatusLabel,
  reviewAlert,
  sizeLabel,
  unallocatedCents,
} from '../public/proofs.js';

test('el objetivo de compresión es 300 KB y el tope del servidor 350 KB', () => {
  assert.equal(PROOF_TARGET_BYTES, 300 * 1024);
  assert.equal(PROOF_MAX_BYTES, 350 * 1024);
  assert.ok(fitsTarget(300 * 1024));
  assert.ok(!fitsTarget(300 * 1024 + 1));
});

test('solo se aceptan JPG, PNG y WebP, igual que el servidor', () => {
  assert.deepEqual(PROOF_ACCEPTED_TYPES, ['image/jpeg', 'image/png', 'image/webp']);
  assert.ok(isAcceptedImageType('image/webp'));
  assert.ok(!isAcceptedImageType('image/gif'));
  assert.ok(!isAcceptedImageType('application/pdf'));
});

test('arrastrar o elegir: toma la primera imagen aceptada de la lista', () => {
  const pdf = { type: 'application/pdf', name: 'a.pdf' };
  const png = { type: 'image/png', name: 'b.png' };
  assert.equal(chooseProofFile([pdf, png]).file, png);
  assert.equal(chooseProofFile([png, { type: 'image/jpeg' }]).file, png, 'la primera que sirve');
});

test('arrastrar algo que no es imagen o un formato no aceptado da mensaje claro', () => {
  assert.match(chooseProofFile([{ type: 'application/pdf' }]).error, /no es una imagen/);
  assert.match(chooseProofFile([{ type: 'image/gif' }]).error, /no se acepta/);
  assert.match(chooseProofFile([{ type: 'image/heic' }]).error, /no se acepta/);
});

test('cancelar el selector (lista vacía) no muestra error ni archivo', () => {
  assert.deepEqual(chooseProofFile([]), {});
  assert.deepEqual(chooseProofFile(undefined), {});
});

test('pegar: toma la imagen del portapapeles; sin imagen avisa; formato no aceptado avisa', () => {
  const shot = { type: 'image/png' };
  assert.equal(chooseProofFromClipboard([{ kind: 'string', type: 'text/plain' }, { kind: 'file', type: 'image/png', getAsFile: () => shot }]).file, shot);
  assert.match(chooseProofFromClipboard([{ kind: 'string', type: 'text/plain' }]).error, /No hay una imagen en el portapapeles/);
  assert.match(chooseProofFromClipboard([{ kind: 'file', type: 'image/gif', getAsFile: () => ({ type: 'image/gif' }) }]).error, /no se acepta/);
});

test('visor: con un solo comprobante no hay navegación; con varios, anterior y siguiente se bloquean en los extremos', () => {
  assert.deepEqual(viewerNav(0, 1), { index: 0, visible: false, prevDisabled: true, nextDisabled: true, count: '' });
  assert.deepEqual(viewerNav(0, 3), { index: 0, visible: true, prevDisabled: true, nextDisabled: false, count: '1 de 3' });
  assert.deepEqual(viewerNav(1, 3), { index: 1, visible: true, prevDisabled: false, nextDisabled: false, count: '2 de 3' });
  assert.deepEqual(viewerNav(2, 3), { index: 2, visible: true, prevDisabled: false, nextDisabled: true, count: '3 de 3' });
});

test('visor: un índice fuera de la lista se acota (p. ej. -1 si no se encontró el comprobante)', () => {
  assert.equal(viewerNav(-1, 3).index, 0);
  assert.equal(viewerNav(9, 3).index, 2);
  assert.equal(viewerNav(0, 0).index, 0);
});

test('estado de la zona: cargando gana a todo; luego vista previa; luego error; si no, vacía', () => {
  assert.equal(proofZoneState({ busy: true, hasPreview: true, error: 'x' }), 'loading');
  assert.equal(proofZoneState({ hasPreview: true, error: 'x' }), 'preview');
  assert.equal(proofZoneState({ error: 'No se pudo leer' }), 'error');
  assert.equal(proofZoneState({}), 'empty');
});

test('punto de alerta en el ⋮: solo si hay comprobantes subidos pendientes de revisar; nada por saldo', () => {
  const proofs = [
    { uploadedByAlias: 'ana', status: 'pendiente' },
    { uploadedByAlias: 'ana', status: 'confirmado' },
    { uploadedByAlias: 'bruno', status: 'pendiente' },
    { uploadedByAlias: null, status: 'pendiente' },
    { uploadedByAlias: 'ana', status: 'rechazado' },
    { uploadedByAlias: null, payerAlias: 'ana', status: 'pendiente' }, // subido solo con imagen desde el diálogo
  ];
  assert.equal(pendingUploadsOf('ana', proofs), 2, 'pendientes de Ana: los que subió y los ligados a ella como pagador');
  assert.equal(pendingUploadsOf('carla', proofs), 0);
  assert.deepEqual(reviewAlert(1), { label: 'Comprobante subido: revisar en Ver pagos' });
  assert.equal(reviewAlert(0), null, 'sin pendientes no hay alerta (aunque deba dinero)');
});

test('"Ver pagos" aparece solo si hay algo registrado: comprobante no rechazado o pago sin comprobante', () => {
  assert.equal(canViewPayments([], 0), false, 'nada registrado: no se muestra');
  assert.equal(canViewPayments([{ status: 'rechazado' }], 0), false, 'solo rechazados: no se muestra');
  assert.equal(canViewPayments([{ status: 'rechazado' }], 500), true, 'hay pago sin comprobante');
  assert.equal(canViewPayments([{ status: 'pendiente' }], 0), true);
  assert.equal(canViewPayments([], 0), false);
});

test('lo registrado de una persona: los suyos, los que tienen su nombre como pagador y los asignados a ella; pendientes primero, rechazados al final', () => {
  const proofs = [
    { id: 1, uploadedByAlias: null, payerAlias: null, status: 'confirmado', allocations: [{ guestAlias: 'ana' }] },
    { id: 2, uploadedByAlias: 'ana', payerAlias: null, status: 'rechazado', allocations: [] },
    { id: 3, uploadedByAlias: null, payerAlias: 'ana', status: 'pendiente', allocations: [] },
    { id: 4, uploadedByAlias: null, payerAlias: null, status: 'pendiente', allocations: [{ guestAlias: 'bruno' }] },
  ];
  assert.deepEqual(personProofs('ana', proofs).map((p) => p.id), [3, 1, 2]);
  assert.deepEqual(personProofs('carla', proofs), []);
});

test('acciones según estado: admin confirma, rechaza o elimina un pendiente; elimina el resto; invitado solo borra pendientes', () => {
  assert.deepEqual(proofActions('pendiente', 'admin'), ['confirm', 'reject', 'delete']);
  assert.deepEqual(proofActions('confirmado', 'admin'), ['delete']);
  assert.deepEqual(proofActions('rechazado', 'admin'), ['delete']);
  assert.deepEqual(proofActions('pendiente', 'guest'), ['delete']);
  assert.deepEqual(proofActions('confirmado', 'guest'), []);
  assert.deepEqual(proofActions('rechazado', 'guest'), []);
});

test('confirmación de borrado: cierra solo si la acción salió bien; si falla, muestra el mensaje y se queda abierta', () => {
  assert.deepEqual(confirmOutcome({ ok: true }), { close: true });
  assert.deepEqual(confirmOutcome({ ok: false, message: 'Ya fue revisado.' }), { close: false, message: 'Ya fue revisado.' });
  assert.deepEqual(confirmOutcome({ ok: false }), { close: false, message: 'No se pudo completar la acción. Inténtalo de nuevo.' });
  assert.deepEqual(confirmOutcome(undefined), { close: false, message: 'No se pudo completar la acción. Inténtalo de nuevo.' });
});

test('confirmar exige monto', () => {
  assert.equal(canConfirmProof(null), false);
  assert.equal(canConfirmProof(1350), true);
});

test('el estado se muestra con el texto adecuado para cada quien', () => {
  assert.equal(proofStatusLabel('pendiente', 'admin'), 'Pendiente');
  assert.equal(proofStatusLabel('pendiente', 'guest'), 'Enviado');
  assert.equal(proofStatusLabel('confirmado', 'guest'), 'Confirmado');
  assert.equal(proofStatusLabel('rechazado', 'guest'), 'Rechazado');
  assert.equal(proofStatusLabel('confirmado'), 'Confirmado');
});

test('sin monto no hay "sin asignar" que calcular', () => {
  assert.equal(unallocatedCents(null, []), null);
});

test('el tamaño se muestra en KB redondeados, nunca 0 KB', () => {
  assert.equal(sizeLabel(245760), '240 KB');
  assert.equal(sizeLabel(10), '1 KB');
});

test('sin asignar = monto menos asignaciones; saldo a favor no genera deuda', () => {
  assert.equal(unallocatedCents(2000, []), 2000);
  assert.equal(unallocatedCents(2000, [{ amountCents: 800 }, { amountCents: 1200 }]), 0);
  assert.equal(owedCents(-650), 0);
  assert.equal(owedCents(750), 750);
});

test('el monto sugerido es lo que queda sin asignar, sin pasar de lo que la persona debe', () => {
  assert.equal(defaultAllocationCents(2000, 1350), 1350);
  assert.equal(defaultAllocationCents(500, 1350), 500);
  assert.equal(defaultAllocationCents(500, -100), 0);
});

test('validación de asignación: monto entero positivo, no más que lo sin asignar ni que la deuda', () => {
  const ctx = { unallocated: 1000, owed: 1350 };
  assert.match(allocationError(null, ctx), /válido/);
  assert.match(allocationError(0, ctx), /válido/);
  assert.match(allocationError(1.5, ctx), /válido/);
  assert.match(allocationError(1001, ctx), /sin asignar/);
  assert.match(allocationError(1000, { unallocated: 2000, owed: 900 }), /debe/);
  assert.equal(allocationError(1000, ctx), null);
});

test('opciones del ⋮: Copiar enlace, Registrar pago y Borrar siempre; Ver pagos solo si hay algo registrado', () => {
  assert.deepEqual(adminMenuItems(false), ['copy', 'assign', 'delete']);
  assert.deepEqual(adminMenuItems(true), ['copy', 'assign', 'view', 'delete']);
  assert.ok(!adminMenuItems(true).includes('manual'), 'sin "Pago manual" como opción aparte');
  assert.ok(!adminMenuItems(true).includes('upload'), 'sin "Subir comprobante" como opción aparte');
  assert.ok(!adminMenuItems(false).includes('view'), 'sin registros no se muestra "Ver pagos"');
});

test('pago sin comprobante: el monto se suma al pago manual (paid_cents) y respeta el tope', () => {
  assert.equal(manualPaymentTotal(0, 1350), 1350, 'sin pagos previos');
  assert.equal(manualPaymentTotal(500, 850), 1350, 'se suma al pago existente');
  assert.equal(manualPaymentTotal(999000, 2000), null, 'supera el tope de $10.000');
  assert.equal(manualPaymentTotal(0, 0), null, 'monto 0 no vale');
});

test('fecha de hoy en Guayaquil: YYYY-MM-DD según la zona America/Guayaquil, no UTC', () => {
  // 2026-12-10 03:00 UTC = 2026-12-09 22:00 en Guayaquil (UTC−5, sin horario de verano).
  const lateUtc = new Date('2026-12-10T03:00:00Z');
  assert.equal(todayInGuayaquil(lateUtc), '2026-12-09', 'con toISOString daría 2026-12-10');
  assert.equal(new Date('2026-12-10T03:00:00Z').toISOString().slice(0, 10), '2026-12-10', 'la trampa de UTC');
  // 2026-12-09 12:00 UTC = 07:00 en Guayaquil: mismo día en ambos.
  assert.equal(todayInGuayaquil(new Date('2026-12-09T12:00:00Z')), '2026-12-09');
  assert.match(todayInGuayaquil(), /^\d{4}-\d{2}-\d{2}$/);
});

test('ID visible del comprobante: "Comprobante #id" con su id de base de datos', () => {
  assert.equal(proofLabel(12), 'Comprobante #12');
  assert.equal(proofLabel(1), 'Comprobante #1');
});

test('"al menos uno": sin imagen ni monto no se guarda, con un mensaje claro', () => {
  assert.equal(paymentKind({ hasImage: false, amountCents: null }), 'none');
  assert.equal(validatePayment({ amountCents: null, hasImage: false }).error, 'Sube un comprobante o indica el monto.');
  assert.equal(PAYMENT_NEEDS_SOMETHING, 'Sube un comprobante o indica el monto.');
});

test('tipos de pago: solo imagen, solo monto, imagen y monto', () => {
  assert.equal(paymentKind({ hasImage: true, amountCents: null }), 'image', 'solo imagen: pendiente sin monto');
  assert.equal(paymentKind({ hasImage: false, amountCents: 1350 }), 'amount', 'solo monto: pago sin comprobante');
  assert.equal(paymentKind({ hasImage: true, amountCents: 1350 }), 'both', 'imagen y monto');
  assert.deepEqual(validatePayment({ amountCents: null, hasImage: true }), { ok: true, kind: 'image', unassignedCents: null });
  assert.deepEqual(validatePayment({ amountCents: 1350, hasImage: false }), { ok: true, kind: 'amount', unassignedCents: null });
});

test('validación del pago: con imagen y monto, asignaciones ≤ monto y ≤ deuda; sin monto no hay asignación', () => {
  const owed = { ana: 1350, bruno: 1250 };
  assert.deepEqual(validatePayment({ amountCents: 2000, hasImage: true, rows: [{ alias: 'ana', cents: 1350 }], owedByAlias: owed }), { ok: true, kind: 'both', unassignedCents: 650 });
  assert.deepEqual(validatePayment({ amountCents: 2000, hasImage: true, rows: [{ alias: 'ana', cents: 1000 }, { alias: 'bruno', cents: 1000 }], owedByAlias: owed }), { ok: true, kind: 'both', unassignedCents: 0 });
  assert.match(validatePayment({ amountCents: 1000, hasImage: true, rows: [{ alias: 'ana', cents: 1500 }], owedByAlias: owed }).error, /debe/, 'supera la deuda');
  assert.match(validatePayment({ amountCents: 1000, hasImage: true, rows: [{ alias: 'ana', cents: 600 }, { alias: 'bruno', cents: 600 }], owedByAlias: owed }).error, /suman más/, 'supera el monto');
  assert.match(validatePayment({ amountCents: 1000, hasImage: true, rows: [{ alias: 'ana', cents: 100 }, { alias: 'ana', cents: 100 }], owedByAlias: owed }).error, /una vez/, 'persona repetida');
  assert.match(validatePayment({ amountCents: null, hasImage: true, rows: [{ alias: 'ana', cents: 100 }], owedByAlias: owed }).error, /indica también el monto/, 'asignar sin monto');
  assert.match(validatePayment({ amountCents: 0, hasImage: true }).error, /entre/, 'monto inválido');
});

test('personas asignables a un comprobante: con saldo pendiente y sin asignación ya en él', () => {
  const guests = [
    { alias: 'ana', balanceCents: 1350 },
    { alias: 'bruno', balanceCents: 0 },
    { alias: 'carla', balanceCents: -650 },
    { alias: 'diego', balanceCents: 750 },
  ];
  assert.deepEqual(assignableGuests(guests, [{ guestAlias: 'diego', amountCents: 100 }]).map((g) => g.alias), ['ana']);
  assert.deepEqual(assignableGuests(guests).map((g) => g.alias), ['ana', 'diego']);
});

test('datos de un pago: monto obligatorio y válido', () => {
  assert.deepEqual(proofFormErrors({ payer: 'Ana', amountCents: 1350 }), {});
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: null }).amount);
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: 0 }).amount);
});

test('validación del formulario de subida: pagador, monto, fecha y referencia', () => {
  assert.deepEqual(proofFormErrors({ payer: 'Ana', amountCents: 1350, paidOn: '2026-12-09', reference: 'TRX' }), {});
  assert.deepEqual(proofFormErrors({ payer: 'Ana', amountCents: 1350 }), {});
  assert.ok(proofFormErrors({ payer: '   ', amountCents: 1350 }).payer);
  assert.ok(proofFormErrors({ payer: 'x'.repeat(81), amountCents: 1350 }).payer);
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: null }).amount);
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: 0 }).amount);
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: 1000001 }).amount);
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: 1350, paidOn: '2026-02-30' }).paidOn);
  assert.ok(proofFormErrors({ payer: 'Ana', amountCents: 1350, reference: 'r'.repeat(61) }).reference);
});


test('del portapapeles toma la primera imagen de tipo archivo y omite texto', () => {
  const shot = { type: 'image/png' };
  const items = [
    { kind: 'string', type: 'text/plain', getAsFile: () => null },
    { kind: 'file', type: 'image/png', getAsFile: () => shot },
    { kind: 'file', type: 'image/jpeg', getAsFile: () => ({ type: 'image/jpeg' }) },
  ];
  assert.equal(firstImageFromItems(items), shot);
  assert.equal(firstImageFromItems([{ kind: 'string', type: 'text/plain' }]), null, 'sin imagen');
  assert.equal(firstImageFromItems([{ kind: 'file', type: 'application/pdf', getAsFile: () => ({}) }]), null, 'pdf no cuenta');
  assert.equal(firstImageFromItems([]), null);
});
