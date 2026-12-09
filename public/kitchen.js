// Resumen de cocina de Administración (sin DOM, para poder probarlo).
// Solo cuenta opciones: no lleva nombres de invitados, contactos, precios ni contabilidad.
// Proteína y postre usan la misma regla de ganador que Resultados (winnersOf de winners.js).
import { csvCell } from './admin-export.js';
import { winnersOf } from './winners.js';

// guests: la lista de administración (solo se usan los ids de voto). config: { proteins, desserts, rices, salads }.
// Devuelve { blocks: [{ key, title, items: [{ id, label, count }], emptyText, breakdown?, sinVotar? }] }
// en el orden Proteína, Postre, Arroz, Ensalada.
//  - Proteína y postre: son globales (todos comen lo mismo). La opción sale por winnersOf (más votos; empate = todas);
//    count es el TOTAL de personas confirmadas (guests.length), no los votos. Sin votos: items vacío.
//    breakdown: votos de cada opción con votos > 0, de mayor a menor (empate: orden del catálogo).
//    sinVotar: invitados sin voto válido para ese campo.
//  - Arroz y ensalada: todas las opciones con al menos una persona (cuenta de votos), de más a menos (empate: orden del catálogo).
export function kitchenSummary(guests, config) {
  const votesOf = (field) => guests.map((g) => g[field]);
  const countOf = (votes, id) => votes.filter((v) => v === id).length;
  const confirmados = guests.length;

  const winnerBlock = (key, title, options, field) => {
    const votes = votesOf(field);
    const items = winnersOf(options, votes).map((w) => ({ id: w.id, label: w.label, count: confirmados }));
    const breakdown = options
      .map((o, index) => ({ label: o.label, count: countOf(votes, o.id), index }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || a.index - b.index)
      .map(({ label, count }) => ({ label, count }));
    const sinVotar = votes.filter((v) => !options.some((o) => o.id === v)).length;
    // Sin invitados no hay votos ni opción que mostrar: la línea dice "Sin invitados todavía" (no "0", porque sin opción no hay nombre que mostrar).
    const emptyText = confirmados ? 'Sin votos todavía' : 'Sin invitados todavía';
    return { key, title, items, emptyText, breakdown, sinVotar };
  };

  const listItems = (options, field) => {
    const votes = votesOf(field);
    return options
      .map((o, index) => ({ id: o.id, label: o.label, count: countOf(votes, o.id), index }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || a.index - b.index)
      .map(({ id, label, count }) => ({ id, label, count }));
  };

  return {
    blocks: [
      winnerBlock('protein', 'Proteína', config.proteins, 'proteinVote'),
      winnerBlock('dessert', 'Postre', config.desserts, 'dessertVote'),
      { key: 'rice', title: 'Arroz', items: listItems(config.rices, 'rice'), emptyText: 'Sin pedidos todavía' },
      { key: 'salad', title: 'Ensalada', items: listItems(config.salads, 'salad'), emptyText: 'Sin pedidos todavía' },
    ],
  };
}

// Desglose de votos en texto: "Pechuga de pavo 4 · Lomo de res 2 · Sin votar: 1". Sin paréntesis (eso lo pone la tarjeta).
// Vacío si el bloque no tiene ganador (sin votos o sin invitados).
function breakdownText(b) {
  if (!b.breakdown || !b.items.length) return '';
  const parts = b.breakdown.map((x) => `${x.label} ${x.count}`);
  if (b.sinVotar > 0) parts.push(`Sin votar: ${b.sinVotar}`);
  return parts.join(' · ');
}

// Secciones del resumen para la tarjeta y el PDF: { title, lines, note }.
// lines: "Opción: personas" (o el texto vacío del bloque). note: desglose entre paréntesis (solo proteína y postre con ganador) o null.
// Texto plano: quien pinte debe usar esc().
export function kitchenSections(summary) {
  return summary.blocks.map((b) => {
    const lines = b.items.length ? b.items.map((i) => `${i.label}: ${i.count}`) : [b.emptyText];
    const detail = breakdownText(b);
    return { title: b.title, lines, note: detail ? `(${detail})` : null };
  });
}

// CSV del resumen: una sección por bloque (misma cabecera), línea en blanco entre secciones.
// Columna Detalle: desglose de votos en proteína y postre (en cada fila ganadora); vacía en arroz y ensalada.
// Sin precios ni contabilidad. Mismo formato que buildGuestsCsv: coma, sin BOM, sin salto final, escape con csvCell.
const KITCHEN_HEAD = ['Tipo', 'Opción', 'Personas', 'Detalle'];
export function buildKitchenCsv(summary) {
  const sections = summary.blocks.map((b) => {
    const detail = breakdownText(b);
    return [KITCHEN_HEAD, ...b.items.map((i) => [b.title, i.label, i.count, detail])];
  });
  const lines = sections.flatMap((sec, i, all) => (i < all.length - 1 ? [...sec, []] : sec));
  return lines.map((cells) => (cells.length ? cells.map(csvCell).join(',') : '')).join('\n');
}
