// Resumen de pagos de Administración (sin DOM, para poder probarlo con node --test).
// Usa solo lo que ya trae GET /api/admin/guests: dueCents, paidCents y balanceCents. No recalcula precios.
// Dinero en centavos enteros. Positivo en balanceCents = debe; negativo = a favor.
import { pendingUploadsOf } from './proofs.js';

// 'paid' = pagó todo lo que debe (saldo <= 0 y con cuota); 'owing' = le falta pagar; 'none' = sin cuota (precio 0).
export function payState(g) {
  if (g.balanceCents > 0) return 'owing';
  if (g.dueCents > 0) return 'paid';
  return 'none';
}

// Filtro de la lista de invitados: 'all' muestra todos; 'paid' y 'owing' solo su grupo.
export function passesFilter(filter, state) {
  if (filter === 'paid') return state === 'paid';
  if (filter === 'owing') return state === 'owing';
  return true;
}

// Quién cubrió a cada persona: si el comprobante confirmado que la cubre lo subió otra persona, su nombre.
// Solo sale si el dato ya llega en la lista de comprobantes (uploadedByAlias). Comprobantes de administración: sin nombre.
export function paidByNames(guests = [], proofs = []) {
  const name = new Map(guests.map((g) => [g.alias, g.fullName]));
  const out = new Map();
  for (const p of [...proofs].sort((a, b) => a.id - b.id)) {
    if (p.status !== 'confirmado' || !p.uploadedByAlias) continue;
    for (const a of p.allocations ?? []) {
      if (a.guestAlias === p.uploadedByAlias || out.has(a.guestAlias)) continue;
      out.set(a.guestAlias, name.get(p.uploadedByAlias) ?? p.uploadedByAlias);
    }
  }
  return out;
}

// Orden estable: por nombre (español) y, si empatan, por alias.
const byName = (a, b) => a.fullName.localeCompare(b.fullName, 'es') || a.alias.localeCompare(b.alias, 'es');

// Cifras, barra y listas del resumen.
//  - totalDueCents: suma de dueCents. paidCents: suma de paidCents.
//  - pendingCents: suma de saldos positivos (lo que falta cobrar). creditCents: suma de saldos negativos en valor absoluto (a favor).
//  - Pagaron = 'paid'; Faltan = 'owing'. El progreso cuenta personas con cuota (paid + owing), no dinero.
//  - percent: entero hacia abajo (5 de 8 → 62 %). Sin personas con cuota: 0 y un texto propio.
//  - paid: { alias, fullName, dueCents, paidCents, paidBy } ordenadas por nombre.
//  - owing: { alias, fullName, dueCents, balanceCents, review } ordenadas por nombre. review: tiene un comprobante pendiente (misma regla del ⋮).
export function paymentsSummary(guests = [], proofs = []) {
  const sum = (f) => guests.reduce((s, g) => s + f(g), 0);
  const paidBy = paidByNames(guests, proofs);
  const paid = [];
  const owing = [];
  for (const g of guests) {
    const state = payState(g);
    if (state === 'paid') {
      paid.push({ alias: g.alias, fullName: g.fullName, dueCents: g.dueCents, paidCents: g.paidCents, paidBy: paidBy.get(g.alias) ?? null });
    } else if (state === 'owing') {
      owing.push({ alias: g.alias, fullName: g.fullName, dueCents: g.dueCents, balanceCents: g.balanceCents, review: pendingUploadsOf(g.alias, proofs) > 0 });
    }
  }
  paid.sort(byName);
  owing.sort(byName);
  const countable = paid.length + owing.length;
  const percent = countable ? Math.floor((paid.length * 100) / countable) : 0;
  return {
    totalDueCents: sum((g) => g.dueCents),
    paidCents: sum((g) => g.paidCents),
    pendingCents: sum((g) => Math.max(0, g.balanceCents)),
    creditCents: sum((g) => Math.max(0, -g.balanceCents)),
    paidCount: paid.length,
    owingCount: owing.length,
    countable,
    percent,
    progressText: countable ? `${percent} % · ${paid.length} de ${countable} pagaron` : 'Sin personas con cuota todavía',
    paid,
    owing,
  };
}
