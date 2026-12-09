import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';

const TOKEN = 'eeee5555eeee5555eeee5555eeee5555';
const base = { channel: 'email', phone: null, dessert_vote: 'tiramisu', rice: 'pesto', salad: 'rusa', updated_at: '' };
// Lomo 1350, pollo 1250, pavo 1350. Pagos: sin pagar, pago exacto, pagó de más, parcial.
const SEED = [
  { ...base, id: 1, alias: 'ana-lopez', full_name: 'Ana López', email: 'ana@mail.com', protein_vote: 'lomo-res', edit_token: TOKEN, paid_cents: 0, invited_by: null, created_at: '2026-12-01T10:00:00Z' },
  { ...base, id: 2, alias: 'bruno-perez', full_name: 'Bruno Pérez', email: 'bruno@mail.com', protein_vote: 'pollo-cordon-bleu', edit_token: 'ffff', paid_cents: 1250, invited_by: 1, created_at: '2026-12-01T10:00:01Z' },
  { ...base, id: 3, alias: 'carla-ruiz', full_name: 'Carla Ruiz', email: 'carla@mail.com', protein_vote: 'pechuga-pavo', edit_token: 'gggg', paid_cents: 2000, invited_by: 1, created_at: '2026-12-01T10:00:02Z' },
  { ...base, id: 4, alias: 'diego-mora', full_name: 'Diego Mora', email: 'diego@mail.com', protein_vote: 'rollo-cerdo', edit_token: 'hhhh', paid_cents: 600, invited_by: null, created_at: '2026-12-01T10:00:03Z' },
];

// D1 falsa con estado en memoria: solo reconoce las consultas que usa src/index.ts en estos caminos.
const makeEnv = () => {
  const rows = structuredClone(SEED);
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
          if (/^\s*SELECT \* FROM guests/.test(sql)) return { results: rows.slice() };
          if (/^\s*SELECT full_name, protein_vote/.test(sql)) return { results: rows.slice() };
          // Totales de comprobantes: este archivo no crea comprobantes, así que no hay asignaciones.
          if (/FROM payment_allocations/.test(sql)) return { results: [] };
          throw new Error(`consulta no soportada: ${sql}`);
        },
        run: async () => {
          const m = sql.match(/^\s*UPDATE guests SET paid_cents = \?1 WHERE alias = \?2/);
          if (!m) throw new Error(`consulta no soportada: ${sql}`);
          const row = rows.find((r) => r.alias === args[1]);
          if (row) row.paid_cents = args[0];
          return { meta: { changes: row ? 1 : 0 } };
        },
      };
      return stmt;
    },
    batch: async () => [],
  };
  return { env: { ASSETS: { fetch: async () => new Response('') }, ADMIN_SECRET: 'secreto', DB }, rows };
};

const call = (env, path, init = {}) => worker.fetch(new Request(`https://x.test${path}`, init), env);
const adminInit = { headers: { authorization: 'Bearer secreto' } };
const put = (env, alias, body, auth = true) =>
  call(env, `/api/admin/guests/${alias}/payment`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer secreto' } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('cada proteína tiene su menú y su precio en centavos', async () => {
  const cfg = await (await call(makeEnv().env, '/api/config')).json();
  const byId = Object.fromEntries(cfg.proteins.map((p) => [p.id, p]));
  assert.deepEqual(
    Object.fromEntries(Object.entries(byId).map(([id, p]) => [id, [p.menu, p.price]])),
    {
      'lomo-res': ['Menú 1 Navidad Tradicional', 1350],
      'pollo-cordon-bleu': ['Menú 2 Delicia Gourmet', 1250],
      'pechuga-pavo': ['Menú 3 Sabor Navideño', 1350],
      'rollo-cerdo': ['Menú 4 Especial de la Casa', 1350],
    },
  );
  assert.equal(cfg.proteins.find((p) => p.id === 'rollo-cerdo').label, 'Rollo de cerdo');
});

test('GET admin calcula monto a pagar, pagado y saldo (debe, a favor, pagado exacto)', async () => {
  const { env } = makeEnv();
  const { guests } = await (await call(env, '/api/admin/guests', adminInit)).json();
  const by = Object.fromEntries(guests.map((g) => [g.alias, g]));
  // Debe: 1350 - 0 = 1350 (sin pagar).
  assert.equal(by['ana-lopez'].dueCents, 1350);
  assert.equal(by['ana-lopez'].dueDollars, '13.50');
  assert.equal(by['ana-lopez'].paidCents, 0);
  assert.equal(by['ana-lopez'].balanceCents, 1350);
  // Pagado exacto: 1250 - 1250 = 0.
  assert.equal(by['bruno-perez'].balanceCents, 0);
  // A favor: 1350 - 2000 = -650.
  assert.equal(by['carla-ruiz'].balanceCents, -650);
  // Parcial: 1350 - 600 = 750.
  assert.equal(by['diego-mora'].balanceCents, 750);
});

test('PUT de pago exige ADMIN_SECRET', async () => {
  const { env, rows } = makeEnv();
  assert.equal((await put(env, 'ana-lopez', { paidCents: 1350 }, false)).status, 401);
  assert.equal((await call(env, '/api/admin/guests/ana-lopez/payment', { method: 'PUT', body: '{"paidCents":1350}' })).status, 401);
  assert.equal(rows[0].paid_cents, 0, 'sin autorización no cambia el pago');
});

test('PUT de pago guarda montos válidos (0 y el tope incluidos)', async () => {
  const { env, rows } = makeEnv();
  assert.equal((await put(env, 'ana-lopez', { paidCents: 1350 })).status, 200);
  assert.equal(rows[0].paid_cents, 1350);
  assert.equal((await put(env, 'ana-lopez', { paidCents: 0 })).status, 200);
  assert.equal(rows[0].paid_cents, 0);
  assert.equal((await put(env, 'ana-lopez', { paidCents: 1000000 })).status, 200);
  assert.equal(rows[0].paid_cents, 1000000);
});

test('PUT de pago rechaza montos inválidos sin tocar el registro', async () => {
  const bad = [
    { paidCents: -1 },
    { paidCents: 13.5 },
    { paidCents: '1350' },
    { paidCents: 1000001 },
    { paidCents: null },
    {},
    '[]',
    'no es json',
  ];
  for (const body of bad) {
    const { env, rows } = makeEnv();
    const res = await put(env, 'ana-lopez', body);
    assert.equal(res.status, 400, `debe rechazar ${JSON.stringify(body)}`);
    assert.equal((await res.json()).error, 'validation');
    assert.equal(rows[0].paid_cents, 0);
  }
});

test('PUT de pago a un alias inexistente responde 404', async () => {
  const { env } = makeEnv();
  assert.equal((await put(env, 'nadie-existe', { paidCents: 100 })).status, 404);
});

test('la ficha de invitado no trae pagos ni saldo, solo su menú', async () => {
  const { env } = makeEnv();
  const res = await call(env, `/api/guests/ana-lopez?k=${TOKEN}`);
  const text = await res.text();
  for (const word of ['paidCents', 'balanceCents', 'dueCents', 'paid_cents', 'dueDollars']) {
    assert.ok(!text.includes(word), `la ficha no debe traer ${word}`);
  }
  const body = JSON.parse(text);
  assert.deepEqual(body.menu, { name: 'Menú 1 Navidad Tradicional', priceCents: 1350, proteinLabel: 'Lomo de res' });
});

test('la ficha refleja el precio nuevo cuando cambia la proteína', async () => {
  const { env, rows } = makeEnv();
  rows[0].protein_vote = 'pollo-cordon-bleu';
  const body = await (await call(env, `/api/guests/ana-lopez?k=${TOKEN}`)).json();
  assert.equal(body.menu.priceCents, 1250);
  assert.equal(body.menu.name, 'Menú 2 Delicia Gourmet');
});

test('resultados traen los cuatro menús con su precio y ningún dato de pagos', async () => {
  const { env } = makeEnv();
  const text = await (await call(env, '/api/results')).text();
  assert.ok(!text.includes('paidCents') && !text.includes('balanceCents'));
  const { menus } = JSON.parse(text);
  assert.equal(menus.length, 4);
  assert.deepEqual(
    menus.map((m) => [m.menu, m.priceCents]),
    [
      ['Menú 1 Navidad Tradicional', 1350],
      ['Menú 2 Delicia Gourmet', 1250],
      ['Menú 3 Sabor Navideño', 1350],
      ['Menú 4 Especial de la Casa', 1350],
    ],
  );
});
