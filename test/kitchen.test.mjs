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
const sections = (list) => kitchenSections(kitchenSummary(list, config));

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

test('kitchenSummary: con 8 invitados, la proteína ganadora muestra 8', () => {
  assert.deepEqual(sections(ocho)[0], { title: 'Proteína', lines: ['Pechuga de pavo: 8'] });
});

test('kitchenSummary: empate en proteína muestra el total de confirmados en cada empatada', () => {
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
  assert.deepEqual(sections(list)[0], { title: 'Proteína', lines: ['Lomo de res: 8', 'Pechuga de pavo: 8'] });
  assert.deepEqual(sections(list)[1], { title: 'Postre', lines: ['Tiramisú: 8', 'Cheesecake de limón: 8'] });
});

test('kitchenSummary: empate de tres proteínas devuelve las tres con el total', () => {
  const list = [
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
    guest('pollo-cordon-bleu', 'tiramisu', 'pesto', 'rusa'),
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
  ];
  const b = block(kitchenSummary(list, config), 'protein');
  assert.deepEqual(b.items.map((i) => [i.id, i.count]), [['lomo-res', 3], ['pollo-cordon-bleu', 3], ['pechuga-pavo', 3]]);
});

test('kitchenSummary: sin votos no hay ganador y la línea dice "Sin votos todavía"', () => {
  const list = [sinVoto, sinVoto, sinVoto];
  const s = kitchenSummary(list, config);
  assert.deepEqual(block(s, 'protein').items, []);
  assert.deepEqual(block(s, 'dessert').items, []);
  assert.deepEqual(sections(list), [
    { title: 'Proteína', lines: ['Sin votos todavía'] },
    { title: 'Postre', lines: ['Sin votos todavía'] },
    { title: 'Arroz', lines: ['Sin pedidos todavía'] },
    { title: 'Ensalada', lines: ['Sin pedidos todavía'] },
  ]);
});

test('kitchenSummary: un invitado sin voto de proteína no cambia el total (sigue siendo 8)', () => {
  const list = [...ocho.slice(0, 7), sinVoto];
  assert.deepEqual(sections(list)[0], { title: 'Proteína', lines: ['Pechuga de pavo: 8'] });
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

test('kitchenSummary: sin invitados, proteína y postre dicen "Sin invitados todavía"', () => {
  const s = kitchenSummary([], config);
  assert.deepEqual(s.blocks.map((b) => [b.key, b.items]), [
    ['protein', []],
    ['dessert', []],
    ['rice', []],
    ['salad', []],
  ]);
  assert.deepEqual(sections([]), [
    { title: 'Proteína', lines: ['Sin invitados todavía'] },
    { title: 'Postre', lines: ['Sin invitados todavía'] },
    { title: 'Arroz', lines: ['Sin pedidos todavía'] },
    { title: 'Ensalada', lines: ['Sin pedidos todavía'] },
  ]);
});

test('kitchenSections: texto exacto de la tarjeta con 8 invitados, sin personas, precios ni contabilidad', () => {
  assert.deepEqual(sections(ocho), [
    { title: 'Proteína', lines: ['Pechuga de pavo: 8'] },
    { title: 'Postre', lines: ['Tiramisú: 8'] },
    { title: 'Arroz', lines: ['Arroz al pesto: 5', 'Arroz cremoso de champiñones: 3'] },
    { title: 'Ensalada', lines: ['Ensalada rusa tradicional: 7', 'Ensalada de espinaca: 1'] },
  ]);
  const text = JSON.stringify(sections(ocho));
  assert.ok(!/\$|Personas|Total|Contabilidad|Menú|Persona Ejemplo/.test(text));
});

test('buildKitchenCsv: proteína y postre con el total de confirmados; arroz y ensalada con votos', () => {
  const csv = buildKitchenCsv(kitchenSummary(ocho, config));
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Tipo,Opción,Personas');
  assert.equal(lines[1], 'Proteína,Pechuga de pavo,8');
  assert.equal(lines[2], '');
  assert.equal(lines[3], 'Tipo,Opción,Personas');
  assert.equal(lines[4], 'Postre,Tiramisú,8');
  assert.equal(lines[5], '');
  assert.ok(lines.includes('Arroz,Arroz al pesto,5'));
  assert.ok(lines.includes('Arroz,Arroz cremoso de champiñones,3'));
  assert.ok(lines.includes('Ensalada,Ensalada rusa tradicional,7'));
  assert.ok(lines.includes('Ensalada,Ensalada de espinaca,1'));
  assert.equal(lines.filter((l) => l === '').length, 3);
  assert.ok(!csv.includes('$') && !csv.includes('Contabilidad') && !csv.includes('Menú'));
  assert.ok(!csv.endsWith('\n'));
  assert.ok(!csv.includes('﻿'));
});

test('buildKitchenCsv: en empate hay una fila por ganador, cada una con el total de confirmados', () => {
  const list = [
    guest('pechuga-pavo', 'tiramisu', 'pesto', 'rusa'),
    guest('lomo-res', 'tiramisu', 'pesto', 'rusa'),
  ];
  const lines = buildKitchenCsv(kitchenSummary(list, config)).split('\n');
  // Orden del catálogo: Lomo de res va antes que Pechuga de pavo.
  assert.equal(lines[1], 'Proteína,Lomo de res,2');
  assert.equal(lines[2], 'Proteína,Pechuga de pavo,2');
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
