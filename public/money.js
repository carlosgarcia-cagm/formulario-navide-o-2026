// Dinero en centavos enteros (sin punto flotante). Sin DOM, para poder probarlo con node --test.

// 1350 → "$13,50". Negativos con signo delante.
export function formatUsd(cents) {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}$${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

// Saldo: positivo = debe; negativo = a favor (le sobra); cero = pagado.
export function saldoLabel(balanceCents) {
  if (balanceCents > 0) return `Debe ${formatUsd(balanceCents)}`;
  if (balanceCents < 0) return `A favor ${formatUsd(-balanceCents)}`;
  return 'Pagado';
}

// 1350 → "13,50" para rellenar el campo de monto.
export function centsToInput(cents) {
  return formatUsd(cents).replace('$', '');
}

// Lee un monto escrito con coma o punto ("13,50", "13.5", "$13", "13"). Devuelve centavos o null si no es válido.
// Máximo $10.000 (1000000 centavos), igual que el servidor.
export function parseUsdToCents(text) {
  const m = String(text ?? '').trim().replace(/^\$\s*/, '').match(/^(\d{1,5})(?:[.,](\d{1,2}))?$/);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cents <= 1000000 ? cents : null;
}
