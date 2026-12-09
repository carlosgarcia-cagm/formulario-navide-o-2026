import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';

// D1 falsa: devuelve exactamente los votos indicados para calcular /api/results.
const envWithVotes = (votes) => {
  const rows = votes.map(([protein_vote, dessert_vote], i) => ({
    alias: `g-${i}`, full_name: `Persona ${i} Prueba`, protein_vote, dessert_vote, rice: 'pesto', salad: 'rusa', created_at: `2026-12-01T10:00:${String(i).padStart(2, '0')}Z`,
  }));
  const DB = {
    prepare: () => ({
      bind: function () { return this; },
      first: async () => null,
      all: async () => ({ results: rows.slice() }),
      run: async () => ({ meta: { changes: 0 } }),
    }),
  };
  return { ASSETS: { fetch: async () => new Response('') }, ADMIN_SECRET: 'secreto', DB };
};

const results = async (votes) => {
  const res = await worker.fetch(new Request('https://x.test/api/results'), envWithVotes(votes));
  return res.json();
};
const ids = (list) => list.map((o) => o.id).sort();

test('un empate en postres devuelve ambos como ganadores', async () => {
  const body = await results([
    ['lomo-res', 'tiramisu'],
    ['lomo-res', 'cheesecake-limon'],
    ['pollo-cordon-bleu', 'tiramisu'],
    ['pollo-cordon-bleu', 'cheesecake-limon'],
    ['pechuga-pavo', 'cheesecake-maracuya'],
  ]);
  assert.deepEqual(ids(body.winners.dessert), ['cheesecake-limon', 'tiramisu']);
  assert.equal(body.winners.dessert[0].votes, 2);
  assert.equal(typeof body.winners.dessert[0].label, 'string');
  assert.ok('detail' in body.winners.dessert[0], 'detail presente aunque sea null');
});

test('sin votos devuelve lista vacía para proteína y postre', async () => {
  const body = await results([]);
  assert.deepEqual(body.winners, { protein: [], dessert: [] });
});

test('un ganador único devuelve un solo elemento', async () => {
  const body = await results([
    ['lomo-res', 'tiramisu'],
    ['lomo-res', 'tiramisu'],
    ['pollo-cordon-bleu', 'cheesecake-limon'],
  ]);
  assert.deepEqual(ids(body.winners.protein), ['lomo-res']);
  assert.deepEqual(ids(body.winners.dessert), ['tiramisu']);
  assert.equal(body.winners.protein.length, 1);
  assert.equal(body.winners.dessert.length, 1);
});

test('un empate en proteínas devuelve ambos como ganadores', async () => {
  const body = await results([
    ['lomo-res', 'tiramisu'],
    ['lomo-res', 'cheesecake-limon'],
    ['rollo-cerdo', 'tiramisu'],
    ['rollo-cerdo', 'cheesecake-limon'],
    ['pechuga-pavo', 'cheesecake-maracuya'],
  ]);
  assert.deepEqual(ids(body.winners.protein), ['lomo-res', 'rollo-cerdo']);
  assert.equal(body.winners.protein[0].votes, 2);
});

test('un empate de tres opciones devuelve las tres', async () => {
  const body = await results([
    ['lomo-res', 'tiramisu'],
    ['pollo-cordon-bleu', 'cheesecake-limon'],
    ['pechuga-pavo', 'cheesecake-maracuya'],
  ]);
  assert.equal(body.winners.protein.length, 3);
  assert.equal(body.winners.dessert.length, 3);
});
