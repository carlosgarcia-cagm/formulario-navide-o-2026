// Ganadores de una votación (sin DOM, para poder probarlo). Misma regla que winners en src/index.ts:
// se cuentan los votos por opción; ganan todas las opciones con el máximo. Sin votos, no hay ganador.

// options: [{ id, label }]. votes: lista de ids votados (puede tener nulos o ids ajenos; se ignoran).
// Devuelve [{ id, label, votes }] con todas las opciones empatadas en el primer lugar, o [] si nadie votó.
export function winnersOf(options, votes) {
  const counts = options.map((o) => ({ id: o.id, label: o.label, votes: votes.filter((v) => v === o.id).length }));
  const max = Math.max(0, ...counts.map((c) => c.votes));
  return max > 0 ? counts.filter((c) => c.votes === max) : [];
}

// Une etiquetas como en Resultados: "A", "A y B", "A, B y C".
export function joinLabels(labels) {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}

// Texto del ganador para Administración e impresión: { label, tie } o null si nadie votó.
// label ya viene unido ("A y B"); tie indica empate (más de un ganador). Sin escapar: quien pinte debe usar esc().
export function winnerLine(options, votes) {
  const list = winnersOf(options, votes);
  if (!list.length) return null;
  return { label: joinLabels(list.map((o) => o.label)), tie: list.length > 1 };
}
