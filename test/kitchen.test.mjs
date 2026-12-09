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

// Invitado como lo entrega /api/admin/guests (solo los campos que usa el resumen, con su nombre para comprobar que no sale).
const guest = (protein, dessert, rice, salad) => ({
  fullName: 'Persona Ejemplo',
  proteinVote: protein,
  dessertVote: dessert,
  rice,
  salad,
});

const block = (s, key) => s.blocks.find((b) => b.key === key);
const sectionsOf = (s) => kitchenSections(s);

// Lomo x2 (postre tiramisú x2), pollo x1 (postre cheesecake). Ganador único en proteína y postre.
const guests = [
  guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
  guest('lomo-res', 'tiramisu', 'pesto', 'espinaca'),
  guest('pollo-cordon-bleu', 'cheesecake-limon', 'champinones', 'rusa'),
];

test('kitchenSummary: proteína y postre muestran solo la opción ganadora', () => {
  const s = kitchenSummary(guests, config);
  assert.deepEqual(block(s, 'protein').items, [{ id: 'lomo-res', label: 'Lomo de res', count: 2 }]);
  assert.deepEqual(block(s, 'dessert').items, [{ id: 'tiramisu', label: 'Tiramisú', count: 2 }]);
});

test('kitchenSummary: empate en proteína y postre devuelve todas las empatadas', () => {
  const list = [
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'cheesecake-limon', 'champinones', 'espinaca'),
  ];
  const s = kitchenSummary(list, config);
  assert.deepEqual(block(s, 'protein').items.map((i) => [i.label, i.count]), [['Lomo de res', 1], ['Pollo cordon bleu', 1]]);
  assert.deepEqual(block(s, 'dessert').items.map((i) => [i.label, i.count]), [['Tiramisú', 1], ['Cheesecake de limón', 1]]);
});

test('kitchenSummary: empate de tres proteínas devuelve las tres', () => {
  const list = [
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'tiramisu', 'pesto', 'rusa'),
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
  ];
  assert.deepEqual(block(kitchenSummary(list, config), 'protein').items.map((i) => i.id), ['lomo-res', 'pollo-cordon-bleu', 'pechuga-pavo']);
});

test('kitchenSummary: sin votos no hay ganador', () => {
  const list = [{ fullName: 'Persona Ejemplo', proteinVote: null, dessertVote: null, rice: null, salad: null }];
  const s = kitchenSummary(list, config);
  assert.deepEqual(block(s, 'protein').items, []);
  assert.deepEqual(block(s, 'dessert').items, []);
  assert.deepEqual(block(s, 'rice').items, []);
});

test('kitchenSummary: arroz y ensalada muestran todas las opciones pedidas, de mayor a menor, sin porcentajes', () => {
  const s = kitchenSummary(guests, config);
  assert.deepEqual(block(s, 'rice').items, [
    { id: 'pesto', label: 'Arroz al pesto', count: 2 },
    { id: 'champinones', label: 'Arroz cremoso de champiñones', count: 1 },
  ]);
  assert.deepEqual(block(s, 'salad').items, [
    { id: 'rusa', label: 'Ensalada rusa tradicional', count: 2 },
    { id: 'espinaca', label: 'Ensalada de espinaca', count: 1 },
  ]);
  for (const b of s.blocks) for (const i of b.items) assert.deepEqual(Object.keys(i), ['id', 'label', 'count']);
});

test('kitchenSummary: las opciones con 0 personas no aparecen', () => {
  const cfg = {
    ...config,
    desserts: [...config.desserts, { id: 'pavlova', label: 'Pavlova' }],
    rices: [...config.rices, { id: 'valenciano', label: 'Arroz valenciano' }],
  };
  const s = kitchenSummary(guests, cfg);
  assert.deepEqual(block(s, 'rice').items.map((i) => i.id), ['pesto', 'champinones']);
  assert.deepEqual(block(s, 'dessert').items.map((i) => i.id), ['tiramisu']);
});

test('kitchenSummary: sin voto válido no aparece en ningún bloque', () => {
  const s = kitchenSummary([...guests, { fullName: 'Persona Ejemplo', proteinVote: null, dessertVote: 'tiramisu', rice: 'pesto', salad: 'rusa' }], config);
  assert.deepEqual(block(s, 'protein').items, [{ id: 'lomo-res', label: 'Lomo de res', count: 2 }]);
  assert.deepEqual(block(s, 'dessert').items, [{ id: 'tiramisu', label: 'Tiramisú', count: 3 }]);
});

test('kitchenSummary: lista vacía no tiene opciones en ningún bloque', () => {
  const s = kitchenSummary([], config);
  assert.deepEqual(s.blocks.map((b) => [b.key, b.items]), [
    ['protein', []],
    ['dessert', []],
    ['rice', []],
    ['salad', []],
  ]);
});

test('kitchenSections: texto exacto de la tarjeta, sin personas, precios ni contabilidad', () => {
  assert.deepEqual(sectionsOf(kitchenSummary(guests, config)), [
    { title: 'Proteína', lines: ['Lomo de res: 2'] },
    { title: 'Postre', lines: ['Tiramisú: 2'] },
    { title: 'Arroz', lines: ['Arroz al pesto: 2', 'Arroz cremoso de champiñones: 1'] },
    { title: 'Ensalada', lines: ['Ensalada rusa tradicional: 2', 'Ensalada de espinaca: 1'] },
  ]);
  const text = JSON.stringify(sectionsOf(kitchenSummary(guests, config)));
  assert.ok(!/\$|Personas|Total|Contabilidad|Menú|Persona Ejemplo/.test(text));
});

test('kitchenSections: empate lista una línea por empatada; sin votos y lista vacía lo indican', () => {
  const tie = [
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'cheesecake-limon', 'champinones', 'espinaca'),
  ];
  const t = sectionsOf(kitchenSummary(tie, config));
  assert.deepEqual(t[0], { title: 'Proteína', lines: ['Lomo de res: 1', 'Pollo cordon bleu: 1'] });
  assert.deepEqual(t[1], { title: 'Postre', lines: ['Tiramisú: 1', 'Cheesecake de limón: 1'] });

  const vacio = sectionsOf(kitchenSummary([], config));
  assert.deepEqual(vacio, [
    { title: 'Proteína', lines: ['Sin votos todavía'] },
    { title: 'Postre', lines: ['Sin votos todavía'] },
    { title: 'Arroz', lines: ['Sin pedidos todavía'] },
    { title: 'Ensalada', lines: ['Sin pedidos todavía'] },
  ]);
});

test('buildKitchenCsv: cabecera Tipo, Opción, Personas; solo ganadores en proteína y postre', () => {
  const csv = buildKitchenCsv(kitchenSummary(guests, config));
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Tipo,Opción,Personas');
  assert.equal(lines[1], 'Proteína,Lomo de res,2');
  assert.equal(lines[2], '');
  assert.equal(lines[3], 'Tipo,Opción,Personas');
  assert.equal(lines[4], 'Postre,Tiramisú,2');
  assert.ok(!lines.some((l) => l.includes('Pollo cordon bleu') || l.includes('Cheesecake')));
  assert.ok(lines.includes('Arroz,Arroz al pesto,2'));
  assert.ok(lines.includes('Arroz,Arroz cremoso de champiñones,1'));
  assert.ok(lines.includes('Ensalada,Ensalada rusa tradicional,2'));
  assert.ok(lines.includes('Ensalada,Ensalada de espinaca,1'));
  assert.equal(lines.filter((l) => l === '').length, 3);
  assert.ok(!csv.includes('$') && !csv.includes('Contabilidad') && !csv.includes('Menú'));
  assert.ok(!csv.endsWith('\n'));
  assert.ok(!csv.includes('﻿'));
});

test('buildKitchenCsv: en empate hay una fila por ganador', () => {
  const list = [
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'tiramisu', 'pesto', 'rusa'),
  ];
  const lines = buildKitchenCsv(kitchenSummary(list, config)).split('\n');
  assert.equal(lines[1], 'Proteína,Lomo de res,1');
  assert.equal(lines[2], 'Proteína,Pollo cordon bleu,1');
});

test('buildKitchenCsv: escapa comas y comillas como csvCell', () => {
  const cfg = { ...config, rices: [{ id: 'x', label: 'Arroz "especial", con queso' }] };
  const csv = buildKitchenCsv(kitchenSummary([guest('lomo-res', 'tiramisu', 'x', 'rusa')], cfg));
  assert.ok(csv.includes('Arroz,"Arroz ""especial"", con queso",1'));
});

test('buildKitchenCsv: sin invitados queda solo la cabecera de cada sección', () => {
  const csv = buildKitchenCsv(kitchenSummary([], config));
  assert.equal(csv.split('\n').filter((l) => l === 'Tipo,Opción,Personas').length, 4);
});
