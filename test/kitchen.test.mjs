import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKitchenCsv, kitchenSections, kitchenSummary } from '../public/kitchen.js';

const config = {
  proteins: [
    { id: 'lomo-res', label: 'Lomo de res', menu: 'Menú 1 Navidad Tradicional', price: 1350 },
    { id: 'pollo-cordon-bleu', label: 'Pollo cordon bleu', menu: 'Menú 2 Delicia Gourmet', price: 1250 },
    { id: 'pechuga-pavo', label: 'Pechuga de pavo', menu: 'Menú 3 Sabor Navideño', price: 1350 },
  ],
  desserts: [
    { id: 'tiramisu', label: 'Tiramisú' },
    { id: 'cheesecake-limon', label: 'Cheesecake de limón' },
  ],
  rices: [
    { id: 'champinones', label: 'Arroz cremoso de champiñones' },
    { id: 'pesto', label: 'Arroz al pesto' },
  ],
  salads: [
    { id: 'rusa', label: 'Ensalada rusa tradicional' },
    { id: 'espinaca', label: 'Ensalada de espinaca' },
  ],
};

// Invitado como lo entrega /api/admin/guests (solo lo que usa el resumen; el nombre sirve para comprobar que no sale).
const guest = (protein, dessert, rice, salad) => ({
  fullName: 'Persona Ejemplo',
  proteinVote: protein,
  dessertVote: dessert,
  rice,
  salad,
});
const sinVoto = { fullName: 'Persona Ejemplo', proteinVote: null, dessertVote: null, rice: null, salad: null };

const block = (s, key) => s.blocks.find((b) => b.key === key);
const sections = (list, cfg = config) => kitchenSections(kitchenSummary(list, cfg));

// 8 confirmados. Proteína: pechuga 4, lomo 2, pollo 2 → gana pechuga. Postre: tiramisú 5, cheesecake 3.
// Arroz: pesto 5, champiñones 3. Ensalada: rusa 7, espinaca 1.
const ocho = [
  guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
  guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
  guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
  guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
  guest('lomo-res', 'cheesecake-limon', 'pesto', 'rusa'),
  guest('lomo-res', 'cheesecake-limon', 'champinones', 'rusa'),
  guest('pollo-cordon-bleu', 'cheesecake-limon', 'champinones', 'espinaca'),
  guest('pollo-cordon-bleu', 'tiramisu', 'champinones', 'rusa'),
];

test('kitchenSummary: proteína y postre ganadores cuentan el total de confirmados, no los votos', () => {
  const s = kitchenSummary(ocho, config);
  assert.deepEqual(block(s, 'protein').items, [{ id: 'pechuga-pavo', label: 'Pechuga de pavo', count: 8 }]);
  assert.deepEqual(block(s, 'dessert').items, [{ id: 'tiramisu', label: 'Tiramisú', count: 8 }]);
});

test('kitchenSummary: desglose de votos ordenado de mayor a menor', () => {
  const s = kitchenSummary(ocho, config);
  assert.deepEqual(block(s, 'protein').breakdown, [
    { label: 'Pechuga de pavo', count: 4 },
    { label: 'Lomo de res', count: 2 },
    { label: 'Pollo cordon bleu', count: 2 },
  ]);
  assert.deepEqual(block(s, 'dessert').breakdown, [
    { label: 'Tiramisú', count: 5 },
    { label: 'Cheesecake de limón', count: 3 },
  ]);
});

test('kitchenSections: con 8 invitados, la línea ganadora y el desglose en paréntesis', () => {
  const [protein, dessert, rice, salad] = sections(ocho);
  assert.deepEqual(protein, {
    title: 'Proteína',
    lines: ['Pechuga de pavo: 8'],
    note: '(Pechuga de pavo 4 · Lomo de res 2 · Pollo cordon bleu 2)',
  });
  assert.deepEqual(dessert, {
    title: 'Postre',
    lines: ['Tiramisú: 8'],
    note: '(Tiramisú 5 · Cheesecake de limón 3)',
  });
  // Arroz y ensalada no cambian: sin desglose.
  assert.deepEqual(rice, { title: 'Arroz', lines: ['Arroz al pesto: 5', 'Arroz cremoso de champiñones: 3'], note: null });
  assert.deepEqual(salad, { title: 'Ensalada', lines: ['Ensalada rusa tradicional: 7', 'Ensalada de espinaca: 1'], note: null });
});

test('kitchenSections: opciones con 0 votos no aparecen en el desglose', () => {
  const cfg = { ...config, proteins: [...config.proteins, { id: 'premium', label: 'Res premium', menu: 'Menú 4', price: 2000 }] };
  const [protein] = sections(ocho, cfg);
  assert.equal(protein.note, '(Pechuga de pavo 4 · Lomo de res 2 · Pollo cordon bleu 2)');
  assert.ok(!protein.note.includes('Res premium'));
});

test('kitchenSections: empate muestra una línea por empatada y un solo desglose debajo del bloque', () => {
  const list = [
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
    guest('lomo-res', 'cheesecake-limon', 'pesto', 'rusa'),
    guest('lomo-res', 'cheesecake-limon', 'pesto', 'rusa'),
    guest('lomo-res', 'cheesecake-limon', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'tiramisu', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'cheesecake-limon', 'pesto', 'rusa'),
  ];
  const [protein, dessert] = sections(list);
  // Orden del catálogo en el empate: Lomo de res antes que Pechuga de pavo.
  assert.deepEqual(protein, {
    title: 'Proteína',
    lines: ['Lomo de res: 8', 'Pechuga de pavo: 8'],
    note: '(Lomo de res 3 · Pechuga de pavo 3 · Pollo cordon bleu 2)',
  });
  assert.deepEqual(dessert, {
    title: 'Postre',
    lines: ['Tiramisú: 8', 'Cheesecake de limón: 8'],
    note: '(Tiramisú 4 · Cheesecake de limón 4)',
  });
});

test('kitchenSections: "Sin votar" aparece en el desglose solo si hay invitados sin voto válido', () => {
  const [protein] = sections([...ocho, sinVoto]);
  assert.equal(protein.lines[0], 'Pechuga de pavo: 9');
  assert.equal(protein.note, '(Pechuga de pavo 4 · Lomo de res 2 · Pollo cordon bleu 2 · Sin votar: 1)');
  const [sinSinVotar] = sections(ocho);
  assert.ok(!sinSinVotar.note.includes('Sin votar'));
});

test('kitchenSections: sin votos muestra "Sin votos todavía" y no lleva paréntesis', () => {
  const list = [sinVoto, sinVoto, sinVoto];
  assert.deepEqual(sections(list), [
    { title: 'Proteína', lines: ['Sin votos todavía'], note: null },
    { title: 'Postre', lines: ['Sin votos todavía'], note: null },
    { title: 'Arroz', lines: ['Sin pedidos todavía'], note: null },
    { title: 'Ensalada', lines: ['Sin pedidos todavía'], note: null },
  ]);
});

test('kitchenSections: sin invitados muestra "Sin invitados todavía" y no lleva paréntesis', () => {
  assert.deepEqual(sections([]), [
    { title: 'Proteína', lines: ['Sin invitados todavía'], note: null },
    { title: 'Postre', lines: ['Sin invitados todavía'], note: null },
    { title: 'Arroz', lines: ['Sin pedidos todavía'], note: null },
    { title: 'Ensalada', lines: ['Sin pedidos todavía'], note: null },
  ]);
});

test('kitchenSummary: arroz y ensalada siguen contando votos, de mayor a menor, sin porcentajes', () => {
  const s = kitchenSummary(ocho, config);
  assert.deepEqual(block(s, 'rice').items, [
    { id: 'pesto', label: 'Arroz al pesto', count: 5 },
    { id: 'champinones', label: 'Arroz cremoso de champiñones', count: 3 },
  ]);
  assert.deepEqual(block(s, 'salad').items, [
    { id: 'rusa', label: 'Ensalada rusa tradicional', count: 7 },
    { id: 'espinaca', label: 'Ensalada de espinaca', count: 1 },
  ]);
  for (const b of s.blocks) for (const i of b.items) assert.deepEqual(Object.keys(i), ['id', 'label', 'count']);
});

test('kitchenSummary: arroz y ensalada excluyen opciones con 0 personas', () => {
  const cfg = {
    ...config,
    desserts: [...config.desserts, { id: 'pavlova', label: 'Pavlova' }],
    rices: [...config.rices, { id: 'valenciano', label: 'Arroz valenciano' }],
  };
  const s = kitchenSummary(ocho, cfg);
  assert.deepEqual(block(s, 'rice').items.map((i) => i.id), ['pesto', 'champinones']);
  assert.deepEqual(block(s, 'dessert').items.map((i) => i.id), ['tiramisu']);
});

test('kitchenSections: texto de la tarjeta con 8 invitados sin precios, personas ni contabilidad', () => {
  const text = JSON.stringify(sections(ocho));
  assert.ok(!/\$|Total|Contabilidad|Menú|Persona Ejemplo/.test(text));
});

test('buildKitchenCsv: columna Detalle con el desglose en proteína y postre; vacía en arroz y ensalada', () => {
  const csv = buildKitchenCsv(kitchenSummary(ocho, config));
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Tipo,Opción,Personas,Detalle');
  assert.equal(lines[1], 'Proteína,Pechuga de pavo,8,Pechuga de pavo 4 · Lomo de res 2 · Pollo cordon bleu 2');
  assert.equal(lines[2], '');
  assert.equal(lines[3], 'Tipo,Opción,Personas,Detalle');
  assert.equal(lines[4], 'Postre,Tiramisú,8,Tiramisú 5 · Cheesecake de limón 3');
  assert.equal(lines[5], '');
  assert.ok(lines.includes('Arroz,Arroz al pesto,5,'));
  assert.ok(lines.includes('Arroz,Arroz cremoso de champiñones,3,'));
  assert.ok(lines.includes('Ensalada,Ensalada rusa tradicional,7,'));
  assert.ok(lines.includes('Ensalada,Ensalada de espinaca,1,'));
  assert.equal(lines.filter((l) => l === '').length, 3);
  assert.ok(!csv.includes('$') && !csv.includes('Contabilidad') && !csv.includes('Menú'));
  assert.ok(!csv.endsWith('\n'));
  assert.ok(!csv.includes('﻿'));
});

test('buildKitchenCsv: en empate hay una fila por ganador, cada una con el mismo desglose', () => {
  const list = [
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
  ];
  const lines = buildKitchenCsv(kitchenSummary(list, config)).split('\n');
  assert.equal(lines[1], 'Proteína,Lomo de res,2,Lomo de res 1 · Pechuga de pavo 1');
  assert.equal(lines[2], 'Proteína,Pechuga de pavo,2,Lomo de res 1 · Pechuga de pavo 1');
});

test('buildKitchenCsv: "Sin votar" va en el Detalle si existe', () => {
  const lines = buildKitchenCsv(kitchenSummary([...ocho, sinVoto], config)).split('\n');
  assert.equal(lines[1], 'Proteína,Pechuga de pavo,9,Pechuga de pavo 4 · Lomo de res 2 · Pollo cordon bleu 2 · Sin votar: 1');
});

test('buildKitchenCsv: escapa comas y comillas como csvCell', () => {
  const cfg = { ...config, rices: [{ id: 'x', label: 'Arroz "especial", con queso' }] };
  const csv = buildKitchenCsv(kitchenSummary([guest('lomo-res', 'tiramisu', 'x', 'rusa')], cfg));
  assert.ok(csv.includes('Arroz,"Arroz ""especial"", con queso",1,'));
});

test('buildKitchenCsv: sin invitados queda solo la cabecera de cada sección', () => {
  const csv = buildKitchenCsv(kitchenSummary([], config));
  assert.equal(csv.split('\n').filter((l) => l === 'Tipo,Opción,Personas,Detalle').length, 4);
});
