import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinLabels, winnerLine, winnersOf } from '../public/winners.js';

const proteins = [
  { id: 'lomo-res', label: 'Lomo de res' },
  { id: 'pechuga-pavo', label: 'Pechuga de pavo' },
  { id: 'pollo-cordon-bleu', label: 'Pollo cordon bleu' },
];
const ids = (list) => list.map((o) => o.id).sort();

test('empate en proteína: devuelve todos los empatados con su número de votos', () => {
  const votes = ['lomo-res', 'lomo-res', 'pechuga-pavo', 'pechuga-pavo', 'pollo-cordon-bleu'];
  const list = winnersOf(proteins, votes);
  assert.deepEqual(ids(list), ['lomo-res', 'pechuga-pavo']);
  assert.equal(list[0].votes, 2);
  assert.equal(joinLabels(list.map((o) => o.label)), 'Lomo de res y Pechuga de pavo');
});

test('sin votos: lista vacía (y sin votos nulos ni ids ajenos)', () => {
  assert.deepEqual(winnersOf(proteins, []), []);
  assert.deepEqual(winnersOf(proteins, [null, undefined, 'no-existe']), []);
});

test('ganador único: un solo elemento', () => {
  const list = winnersOf(proteins, ['pollo-cordon-bleu', 'pollo-cordon-bleu', 'lomo-res']);
  assert.deepEqual(ids(list), ['pollo-cordon-bleu']);
  assert.equal(list.length, 1);
  assert.equal(joinLabels(list.map((o) => o.label)), 'Pollo cordon bleu');
});

test('tres empatados: los tres, unidos con " y "', () => {
  const votes = ['lomo-res', 'pechuga-pavo', 'pollo-cordon-bleu'];
  const list = winnersOf(proteins, votes);
  assert.equal(list.length, 3);
  assert.equal(joinLabels(list.map((o) => o.label)), 'Lomo de res, Pechuga de pavo y Pollo cordon bleu');
});

test('joinLabels: vacío y una sola etiqueta', () => {
  assert.equal(joinLabels([]), '');
  assert.equal(joinLabels(['Tiramisú']), 'Tiramisú');
});

test('winnerLine: sin votos devuelve null; ganador único sin empate; empate marca tie', () => {
  assert.equal(winnerLine(proteins, []), null);
  assert.deepEqual(winnerLine(proteins, ['lomo-res']), { label: 'Lomo de res', tie: false });
  assert.deepEqual(
    winnerLine(proteins, ['lomo-res', 'pechuga-pavo']),
    { label: 'Lomo de res y Pechuga de pavo', tie: true },
  );
});
