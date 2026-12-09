// Resumen de cocina de Administración (sin DOM, para poder probarlo).
// Solo cuenta opciones: no lleva nombres de invitados, contactos, precios ni contabilidad.
// Proteína y postre usan la misma regla de ganador que Resultados (winnersOf de winners.js).
import { csvCell } from './admin-export.js';
import { winnersOf } from './winners.js';

// guests: la lista de administración (solo se usan los ids de voto). config: { proteins, desserts, rices, salads }.
// Devuelve { blocks: [{ key, title, items: [{ id, label, count }], emptyText }] } en el orden Proteína, Postre, Arroz, Ensalada.
//  - Proteína y postre: son globales (todos comen lo mismo). La opción sale por winnersOf (más votos; empate = todas);
//    count es el TOTAL de personas confirmadas (guests.length), no los votos. Sin votos: items vacío.
//  - Arroz y ensalada: todas las opciones con al menos una persona (cuenta de votos), de más a menos (empate: orden del catálogo).
export function kitchenSummary(guests, config) {
  const votesOf = (field) => guests.map((g) => g[field]);
  const countOf = (votes, id) => votes.filter((v) => v === id).length;
  const confirmados = guests.length;

  const winnerItems = (options, field) =>
    winnersOf(options, votesOf(field)).map((w) => ({ id: w.id, label: w.label, count: confirmados }));

  const listItems = (options, field) => {
    const votes = votesOf(field);
    return options
      .map((o, index) => ({ id: o.id, label: o.label, count: countOf(votes, o.id), index }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || a.index - b.index)
      .map(({ id, label, count }) => ({ id, label, count }));
  };

  // Sin invitados no hay votos ni opción que mostrar: la línea dice "Sin invitados todavía" (no "0", porque sin opción no hay nombre que mostrar).
  const votesText = confirmados ? 'Sin votos todavía' : 'Sin invitados todavía';
  return {
    blocks: [
      { key: 'protein', title: 'Proteína', items: winnerItems(config.proteins, 'proteinVote'), emptyText: votesText },
      { key: 'dessert', title: 'Postre', items: winnerItems(config.desserts, 'dessertVote'), emptyText: votesText },
      { key: 'rice', title: 'Arroz', items: listItems(config.rices, 'rice'), emptyText: 'Sin pedidos todavía' },
      { key: 'salad', title: 'Ensalada', items: listItems(config.salads, 'salad'), emptyText: 'Sin pedidos todavía' },
    ],
  };
}

// Secciones del resumen para la tarjeta y el PDF: { title, lines } con líneas "Opción: personas".
// Texto plano: quien pinte debe usar esc().
export function kitchenSections(summary) {
  return summary.blocks.map((b) => {
    const lines = b.items.length ? b.items.map((i) => `${i.label}: ${i.count}`) : [b.emptyText];
    return { title: b.title, lines };
  });
}

// CSV del resumen: una sección por bloque (misma cabecera), línea en blanco entre secciones.
// Sin precios ni contabilidad. Mismo formato que buildGuestsCsv: coma, sin BOM, sin salto final, escape con csvCell.
const KITCHEN_HEAD = ['Tipo', 'Opción', 'Personas'];
export function buildKitchenCsv(summary) {
  const sections = summary.blocks.map((b) => [KITCHEN_HEAD, ...b.items.map((i) => [b.title, i.label, i.count])]);
  const lines = sections.flatMap((sec, i, all) => (i < all.length - 1 ? [...sec, []] : sec));
  return lines.map((cells) => (cells.length ? cells.map(csvCell).join(',') : '')).join('\n');
}
