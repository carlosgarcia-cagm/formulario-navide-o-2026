import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';

// D1 falsa con estado en memoria: guarda las filas insertadas y responde al conteo y al listado.
const makeEnv = (seed = 0) => {
  const rows = [];
  for (let i = 0; i < seed; i++) {
    rows.push({ alias: `seed-${i}`, full_name: `Seed ${i} Test`, channel: 'email', email: `s${i}@mail.com`, phone: null,
      protein_vote: 'lomo-res', dessert_vote: 'tiramisu', rice: 'pesto', salad: 'rusa', edit_token: 'tok', created_at: `2026-12-01T10:00:${String(i).padStart(2, '0')}Z`, updated_at: '' });
  }
  const DB = {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind: (...a) => ((args = a), stmt),
        first: async () => {
          if (/COUNT\(\*\)/.test(sql)) return { n: rows.length };
          return rows.find((r) => r.alias === args[0]) ?? null;
        },
        all: async () => ({ results: rows.slice() }),
        run: async () => {
          if (/^\s*INSERT/.test(sql)) {
            if (rows.some((r) => r.alias === args[0])) throw new Error('UNIQUE constraint failed: guests.alias');
            const [alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token] = args;
            rows.push({ alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token, created_at: new Date().toISOString(), updated_at: '' });
          }
          return { meta: { changes: 1 } };
        },
      };
      return stmt;
    },
  };
  return { env: { ASSETS: { fetch: async () => new Response('') }, ADMIN_SECRET: 'secreto', DB }, rows };
};

const call = (env, path, init = {}) => worker.fetch(new Request(`https://x.test${path}`, init), env);
const guestBody = (i) => ({
  fullName: `Persona ${i} Prueba`, alias: `persona-${i}`, channel: 'email', email: `p${i}@mail.com`,
  proteinVote: 'lomo-res', dessertVote: 'tiramisu', rice: 'pesto', salad: 'rusa',
});

test('se pueden registrar más de 11 invitados sin error de cupo', async () => {
  const { env, rows } = makeEnv();
  for (let i = 1; i <= 12; i++) {
    const res = await call(env, '/api/guests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(guestBody(i)) });
    assert.equal(res.status, 201, `invitado ${i} debe crearse`);
  }
  assert.equal(rows.length, 12);
});

test('un alias repetido sigue respondiendo 409 con mensaje de alias', async () => {
  const { env } = makeEnv();
  const post = () => call(env, '/api/guests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(guestBody(1)) });
  assert.equal((await post()).status, 201);
  const dup = await post();
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).errors.alias, 'Ese alias ya está en uso. Prueba con otro.');
});

test('/api/config devuelve minimum 8 y reached según confirmados, sin capacity ni available', async () => {
  for (const [seed, reached] of [[0, false], [7, false], [8, true], [12, true]]) {
    const { env } = makeEnv(seed);
    const body = await (await call(env, '/api/config')).json();
    assert.equal(body.minimum, 8, `minimum con ${seed} confirmados`);
    assert.equal(body.confirmed, seed);
    assert.equal(body.reached, reached, `reached con ${seed} confirmados`);
    assert.equal(body.closed, false);
    assert.equal('capacity' in body, false);
    assert.equal('available' in body, false);
    assert.equal('capacity' in body.event, false);
  }
});

test('/api/results devuelve minimum y reached, sin capacity', async () => {
  const { env } = makeEnv(8);
  const body = await (await call(env, '/api/results')).json();
  assert.equal(body.minimum, 8);
  assert.equal(body.reached, true);
  assert.equal(body.confirmed, 8);
  assert.equal('capacity' in body, false);
});

test('GET /api/admin/guests devuelve minimum y no capacity', async () => {
  const { env } = makeEnv(2);
  const body = await (await call(env, '/api/admin/guests', { headers: { authorization: 'Bearer secreto' } })).json();
  assert.equal(body.minimum, 8);
  assert.equal('capacity' in body, false);
});
