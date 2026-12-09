// Resumen de cocina de Administración (sin DOM, para poder probarlo).
// Solo cuenta opciones: no lleva nombres de invitados, contactos, precios ni contabilidad.
// Proteína y postre usan la misma regla de ganador que Resultados (winnersOf de winners.js).
import { csvCell } from './admin-export.js';
import { winnersOf } from './winners.js';

// guests: la lista de administración (solo se usan los ids de voto). config: { proteins, desserts, rices, salads }.
// Devuelve { blocks: [{ key, title, items: [{ id, label, count }] }] } en el orden Proteína, Postre, Arroz, Ensalada.
//  - Proteína y postre: solo la opción ganadora; con empate, todas las empatadas. Sin votos: items vacío.
//  - Arroz y ensalada: todas las opciones con al menos una persona, de más a menos pedidas (empate: orden del catálogo).
export function kitchenSummary(guests, config) {
  const votesOf = (field) => guests.map((g) => g[field]);
  const countOf = (votes, id) => votes.filter((v) => v === id).length;

  const winnerItems = (options, field) =>
    winnersOf(options, votesOf(field)).map((w) => ({ id: w.id, label: w.label, count: w.votes }));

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
      { key: 'protein', title: 'Proteína', items: winnerItems(config.proteins, 'proteinVote') },
      { key: 'dessert', title: 'Postre', items: winnerItems(config.desserts, 'dessertVote') },
      { key: 'rice', title: 'Arroz', items: listItems(config.rices, 'rice') },
      { key: 'salad', title: 'Ensalada', items: listItems(config.salads, 'salad') },
    ],
  };
}

// Secciones del resumen para la tarjeta y el PDF: { title, lines } con líneas "Opción: personas".
// Texto plano: quien pinte debe usar esc().
export function kitchenSections(summary) {
  return summary.blocks.map((b) => {
    const empty = b.key === 'protein' || b.key === 'dessert' ? 'Sin votos todavía' : 'Sin pedidos todavía';
    const lines = b.items.length ? b.items.map((i) => `${i.label}: ${i.count}`) : [empty];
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
