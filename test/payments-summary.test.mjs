import { test } from 'node:test';
import assert from 'node:assert/strict';
import { payState, passesFilter, paidByNames, paymentsSummary } from '../public/payments-summary.js';

// Datos mínimos con la forma de GET /api/admin/guests.
const g = (alias, fullName, dueCents, paidCents) => ({ alias, fullName, dueCents, paidCents, balanceCents: dueCents - paidCents });

const guests = [
  g('ana', 'Ana López', 1350, 1350), // pagó
  g('bruno', 'Bruno Pérez', 1250, 0), // falta
  g('carla', 'Carla Ruiz', 1350, 500), // falta 850
  g('diego', 'Diego Mora', 1350, 2000), // a favor 650
  g('elena', 'Elena Vega', 0, 0), // sin cuota
  g('fer', 'Fernando Ruiz', 1250, 1250), // pagó
];

test('estado de pago: pagó, falta, sin cuota y a favor', () => {
  assert.equal(payState(g('x', 'X', 1350, 1350)), 'paid');
  assert.equal(payState(g('x', 'X', 1350, 2000)), 'paid', 'a favor también cuenta como pagó');
  assert.equal(payState(g('x', 'X', 1350, 0)), 'owing');
  assert.equal(payState(g('x', 'X', 0, 0)), 'none', 'sin cuota no es ni pagó ni falta');
  assert.equal(payState(g('x', 'X', 0, 500)), 'none', 'sin cuota con pago a favor: no cuenta');
});

test('totales: total a cobrar, cobrado, pendiente y a favor a partir de los valores del servidor', () => {
  const s = paymentsSummary(guests);
  assert.equal(s.totalDueCents, 1350 + 1250 + 1350 + 1350 + 0 + 1250);
  assert.equal(s.paidCents, 1350 + 0 + 500 + 2000 + 0 + 1250);
  assert.equal(s.pendingCents, 1250 + 850, 'pendiente = suma de saldos positivos');
  assert.equal(s.creditCents, 650, 'a favor = suma de saldos negativos en valor absoluto');
});

test('pendiente y a favor no se compensan entre sí', () => {
  const s = paymentsSummary([g('a', 'A', 1000, 0), g('b', 'B', 1000, 1600)]);
  assert.equal(s.pendingCents, 1000);
  assert.equal(s.creditCents, 600);
});

test('barra: personas que pagaron frente a las que tienen cuota; porcentaje hacia abajo', () => {
  const s = paymentsSummary(guests);
  assert.equal(s.paidCount, 3, 'ana, diego y fer');
  assert.equal(s.owingCount, 2, 'bruno y carla');
  assert.equal(s.countable, 5, 'elena no cuenta: no tiene cuota');
  assert.equal(s.percent, 60);
  assert.equal(s.progressText, '60 % · 3 de 5 pagaron');
});

test('62 % con 5 de 8: el porcentaje se redondea hacia abajo', () => {
  const eight = Array.from({ length: 8 }, (_, i) => g(`p${i}`, `P ${i}`, 1000, i < 5 ? 1000 : 0));
  const s = paymentsSummary(eight);
  assert.equal(s.percent, 62);
  assert.equal(s.progressText, '62 % · 5 de 8 pagaron');
});

test('listas: pagaron y faltan ordenadas por nombre; sin duplicados entre listas', () => {
  const s = paymentsSummary(guests);
  // Ana López, Diego Mora, Fernando Ruiz
  assert.deepEqual(s.paid.map((p) => p.alias), ['ana', 'diego', 'fer']);
  assert.deepEqual(s.owing.map((o) => o.alias), ['bruno', 'carla']);
  assert.deepEqual(s.paid.find((p) => p.alias === 'ana'), { alias: 'ana', fullName: 'Ana López', dueCents: 1350, paidCents: 1350, paidBy: null });
  assert.equal(s.owing.find((o) => o.alias === 'carla').balanceCents, 850);
});

test('orden estable: nombres iguales se ordenan por alias, sin importar el orden de entrada', () => {
  const a = paymentsSummary([g('ruiz-2', 'Carla Ruiz', 1000, 1000), g('ruiz-1', 'Carla Ruiz', 1000, 1000)]);
  const b = paymentsSummary([g('ruiz-1', 'Carla Ruiz', 1000, 1000), g('ruiz-2', 'Carla Ruiz', 1000, 1000)]);
  assert.deepEqual(a.paid.map((p) => p.alias), ['ruiz-1', 'ruiz-2']);
  assert.deepEqual(b.paid.map((p) => p.alias), ['ruiz-1', 'ruiz-2']);
});

test('lista vacía: sin invitados no hay cifras ni barra con división por cero', () => {
  const s = paymentsSummary([]);
  assert.deepEqual([s.totalDueCents, s.paidCents, s.pendingCents, s.creditCents], [0, 0, 0, 0]);
  assert.equal(s.percent, 0);
  assert.equal(s.progressText, 'Sin personas con cuota todavía');
  assert.deepEqual([s.paid, s.owing], [[], []]);
});

test('sin personas con cuota (dueCents 0): no hay pagaron ni faltan, y el porcentaje es 0', () => {
  const s = paymentsSummary([g('a', 'A', 0, 0), g('b', 'B', 0, 300)]);
  assert.equal(s.countable, 0);
  assert.equal(s.percent, 0);
  assert.equal(s.progressText, 'Sin personas con cuota todavía');
  assert.equal(s.creditCents, 300, 'el dinero sí cuenta como a favor');
});

test('quién pagó: el comprobante confirmado lo subió otra persona → su nombre; si lo subió la misma persona o administración, no', () => {
  const people = [g('ana', 'Ana López', 1350, 1350), g('bruno', 'Bruno Pérez', 1250, 1250)];
  const proofs = [
    { id: 1, status: 'confirmado', uploadedByAlias: 'bruno', allocations: [{ guestAlias: 'ana' }] },
    { id: 2, status: 'confirmado', uploadedByAlias: 'bruno', allocations: [{ guestAlias: 'bruno' }] },
    { id: 3, status: 'confirmado', uploadedByAlias: null, allocations: [{ guestAlias: 'ana' }] },
  ];
  const by = paidByNames(people, proofs);
  assert.equal(by.get('ana'), 'Bruno Pérez', 'Bruno subió el comprobante que cubre a Ana');
  assert.equal(by.has('bruno'), false, 'subió su propio comprobante: no se muestra');
  const s = paymentsSummary(people, proofs);
  assert.equal(s.paid.find((p) => p.alias === 'ana').paidBy, 'Bruno Pérez');
  assert.equal(s.paid.find((p) => p.alias === 'bruno').paidBy, null);
});

test('quién pagó: comprobantes pendientes o rechazados no cuentan', () => {
  const people = [g('ana', 'Ana', 1350, 1350), g('bruno', 'Bruno', 1250, 0)];
  const proofs = [
    { id: 1, status: 'pendiente', uploadedByAlias: 'bruno', allocations: [{ guestAlias: 'ana' }] },
    { id: 2, status: 'rechazado', uploadedByAlias: 'bruno', allocations: [{ guestAlias: 'ana' }] },
  ];
  assert.equal(paidByNames(people, proofs).has('ana'), false);
});

test('faltan: marca de comprobante por revisar cuando tiene un pendiente (subido por la persona o ligado como pagador)', () => {
  const people = [g('bruno', 'Bruno', 1250, 0), g('carla', 'Carla', 1350, 0)];
  const proofs = [
    { id: 1, status: 'pendiente', uploadedByAlias: 'bruno', payerAlias: null, allocations: [] },
    { id: 2, status: 'pendiente', uploadedByAlias: null, payerAlias: 'carla', allocations: [] },
    { id: 3, status: 'rechazado', uploadedByAlias: 'carla', payerAlias: null, allocations: [] },
  ];
  const s = paymentsSummary(people, proofs);
  assert.deepEqual(s.owing.map((o) => [o.alias, o.review]), [['bruno', true], ['carla', true]]);
  const none = paymentsSummary(people, [{ id: 3, status: 'rechazado', uploadedByAlias: 'carla', payerAlias: null, allocations: [] }]);
  assert.deepEqual(none.owing.map((o) => o.review), [false, false], 'rechazados no marcan');
});

test('filtro: Todos no oculta nada; Pagaron y Faltan solo su grupo; sin cuota no sale en ninguno', () => {
  assert.equal(passesFilter('all', 'paid'), true);
  assert.equal(passesFilter('all', 'owing'), true);
  assert.equal(passesFilter('all', 'none'), true);
  assert.equal(passesFilter('paid', 'paid'), true);
  assert.equal(passesFilter('paid', 'owing'), false);
  assert.equal(passesFilter('owing', 'owing'), true);
  assert.equal(passesFilter('owing', 'paid'), false);
  assert.equal(passesFilter('paid', 'none'), false);
  assert.equal(passesFilter('owing', 'none'), false);
});
