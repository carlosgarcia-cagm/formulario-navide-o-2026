import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';

// Personas sembradas: Ana invitó a Bruno; Carla invitó a Diego; Ana y Carla no tienen invitador.
const TOKENS = {
  'ana-lopez': 'aaaa1111aaaa1111aaaa1111aaaa1111',
  'bruno-perez': 'bbbb2222bbbb2222bbbb2222bbbb2222',
  'carla-ruiz': 'cccc3333cccc3333cccc3333cccc3333',
  'diego-mora': 'dddd4444dddd4444dddd4444dddd4444',
};
const ALL_TOKENS = Object.values(TOKENS);
const SEED = [
  { id: 1, alias: 'ana-lopez', full_name: 'Ana López', invited_by: null },
  { id: 2, alias: 'bruno-perez', full_name: 'Bruno Pérez', invited_by: 1 },
  { id: 3, alias: 'carla-ruiz', full_name: 'Carla Ruiz', invited_by: null },
  { id: 4, alias: 'diego-mora', full_name: 'Diego Mora', invited_by: 3 },
].map((p, i) => ({
  ...p, channel: 'email', email: `${p.alias}@mail.com`, phone: null, protein_vote: 'lomo-res', dessert_vote: 'tiramisu',
  rice: 'pesto', salad: 'rusa', edit_token: TOKENS[p.alias], created_at: `2026-12-01T10:00:0${i}Z`, updated_at: '',
}));

// D1 falsa con estado en memoria: reconoce las consultas que usa src/index.ts.
const makeEnv = () => {
  const rows = structuredClone(SEED);
  let nextId = 5;
  const DB = {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind: (...a) => ((args = a), stmt),
        first: async () => {
          if (/COUNT\(\*\)/.test(sql)) return { n: rows.length };
          if (/WHERE alias = \?1/.test(sql)) return rows.find((r) => r.alias === args[0]) ?? null;
          throw new Error(`consulta no soportada: ${sql}`);
        },
        all: async () => {
          if (/WHERE invited_by = \?1/.test(sql)) return { results: rows.filter((r) => r.invited_by === args[0]) };
          return { results: rows.slice() };
        },
        run: async () => {
          if (/^\s*INSERT INTO guests/.test(sql)) {
            if (rows.some((r) => r.alias === args[0])) throw new Error('UNIQUE constraint failed: guests.alias');
            const [alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token, invited_by] = args;
            rows.push({ id: nextId++, alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token, invited_by: invited_by ?? null, created_at: new Date().toISOString(), updated_at: '' });
          } else if (/^\s*UPDATE guests SET invited_by = NULL/.test(sql)) {
            const parent = rows.find((r) => r.alias === args[0]);
            for (const r of rows) if (parent && r.invited_by === parent.id) r.invited_by = null;
          } else if (/^\s*DELETE FROM guests WHERE alias = \?1/.test(sql)) {
            const i = rows.findIndex((r) => r.alias === args[0]);
            if (i >= 0) rows.splice(i, 1);
          } else {
            throw new Error(`consulta no soportada: ${sql}`);
          }
          return { meta: { changes: 1 } };
        },
      };
      return stmt;
    },
    batch: async (stmts) => {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { env: { ASSETS: { fetch: async () => new Response('') }, ADMIN_SECRET: 'secreto', DB }, rows };
};

const call = (env, path, init = {}) => worker.fetch(new Request(`https://x.test${path}`, init), env);
const adminInit = { headers: { authorization: 'Bearer secreto' } };
const guestBody = (alias) => ({
  fullName: `Persona ${alias} Prueba`, alias, channel: 'email', email: `${alias}@mail.com`,
  proteinVote: 'lomo-res', dessertVote: 'tiramisu', rice: 'pesto', salad: 'rusa',
});
const post = (env, query, body) =>
  call(env, `/api/guests${query}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('POST con by/k válidos guarda invited_by con el id de quien invita', async () => {
  const { env, rows } = makeEnv();
  const res = await post(env, `?by=ana-lopez&k=${TOKENS['ana-lopez']}`, guestBody('nueva-persona'));
  assert.equal(res.status, 201);
  const created = await res.json();
  assert.equal(created.alias, 'nueva-persona');
  assert.ok(created.token);
  const row = rows.find((r) => r.alias === 'nueva-persona');
  assert.equal(row.invited_by, 1, 'invited_by debe ser el id de Ana');
});

test('POST sin by/k deja invited_by en null', async () => {
  const { env, rows } = makeEnv();
  assert.equal((await post(env, '', guestBody('sin-invitador'))).status, 201);
  assert.equal(rows.find((r) => r.alias === 'sin-invitador').invited_by, null);
});

test('POST con by/k inválidos responde 401 y no crea nada', async () => {
  const { env, rows } = makeEnv();
  const before = rows.length;
  const cases = [
    `?by=ana-lopez&k=${TOKENS['carla-ruiz']}`, // token de otra persona
    `?by=ana-lopez&k=token-falso`,
    `?by=no-existe&k=${TOKENS['ana-lopez']}`, // invitador inexistente
    `?by=ana-lopez`, // sin token
    `?k=${TOKENS['ana-lopez']}`, // sin invitador
    `?by=&k=`,
  ];
  for (const q of cases) {
    const res = await post(env, q, guestBody(`intento-${rows.length}`));
    assert.equal(res.status, 401, `debe rechazar ${q}`);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
  }
  assert.equal(rows.length, before, 'no debe crear ninguna persona');
});

test('la ficha propia devuelve invitees solo con los invitados de esa persona y su token', async () => {
  const { env } = makeEnv();
  const body = await (await call(env, `/api/guests/ana-lopez?k=${TOKENS['ana-lopez']}`)).json();
  assert.deepEqual(body.invitees.map((i) => i.alias), ['bruno-perez']);
  assert.equal(body.invitees[0].token, TOKENS['bruno-perez']);
  assert.equal(body.invitees[0].fullName, 'Bruno Pérez');
  for (const key of ['channel', 'email', 'phone', 'proteinVote', 'dessertVote', 'rice', 'salad']) {
    assert.ok(key in body.invitees[0], `invitee debe traer ${key}`);
  }
  assert.ok(!('token' in body.guest), 'la ficha propia no devuelve su propio token');
  const text = JSON.stringify(body);
  assert.ok(!text.includes(TOKENS['diego-mora']), 'no debe mostrar invitados de otra persona');
  assert.ok(!text.includes(TOKENS['carla-ruiz']), 'no debe mostrar tokens ajenos');
});

test('la persona agregada no ve quién la invitó', async () => {
  const { env } = makeEnv();
  const text = await (await call(env, `/api/guests/bruno-perez?k=${TOKENS['bruno-perez']}`)).text();
  assert.ok(!text.includes('invited'), 'sin campo invited_by');
  assert.ok(!text.includes('ana-lopez'), 'no muestra el alias de quien la invitó');
  assert.ok(!text.includes(TOKENS['ana-lopez']), 'no muestra el token de quien la invitó');
  assert.deepEqual(JSON.parse(text).invitees, []);
});

test('config, results y CSV no incluyen tokens ni invited_by', async () => {
  const { env } = makeEnv();
  for (const path of ['/api/config', '/api/results']) {
    const text = await (await call(env, path)).text();
    for (const t of ALL_TOKENS) assert.ok(!text.includes(t), `${path} no debe exponer tokens`);
    assert.ok(!text.includes('invited'), `${path} no debe exponer invited_by`);
  }
  const csv = await (await call(env, '/api/admin/export.csv', adminInit)).text();
  for (const t of ALL_TOKENS) assert.ok(!csv.includes(t), 'el CSV no debe exponer tokens');
  assert.ok(!csv.includes('invit'), 'el CSV no debe exponer invited_by');
});

test('admin GET /api/admin/guests devuelve invitedBy (alias de quien invitó o null)', async () => {
  const { env } = makeEnv();
  const { guests } = await (await call(env, '/api/admin/guests', adminInit)).json();
  const by = Object.fromEntries(guests.map((g) => [g.alias, g.invitedBy]));
  assert.deepEqual(by, { 'ana-lopez': null, 'bruno-perez': 'ana-lopez', 'carla-ruiz': null, 'diego-mora': 'carla-ruiz' });
});

test('borrar a quien invitó deja a sus invitados sin invitador y no falla', async () => {
  const { env, rows } = makeEnv();
  const res = await call(env, '/api/admin/guests/ana-lopez', { method: 'DELETE', ...adminInit });
  assert.equal(res.status, 200);
  assert.ok(!rows.some((r) => r.alias === 'ana-lopez'));
  assert.equal(rows.find((r) => r.alias === 'bruno-perez').invited_by, null);
});
