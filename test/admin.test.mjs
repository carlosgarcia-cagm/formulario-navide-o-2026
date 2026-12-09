import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';

const TOKEN = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const ROW = {
  id: 1, alias: 'ana-lopez', full_name: 'Ana López', channel: 'email', email: 'ana@mail.com',
  phone: null, protein_vote: 'lomo-res', dessert_vote: 'tiramisu', rice: 'pesto', salad: 'rusa',
  edit_token: TOKEN, paid_cents: 0, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z',
};

// D1 falsa: cualquier consulta devuelve la misma fila (o el conteo), salvo la de invitados de una persona (sin invitados).
const fakeEnv = () => {
  const makeStmt = (sql) => {
    const stmt = {
      bind: () => stmt,
      first: async () => ({ n: 1, ...ROW }),
      all: async () => ({ results: /invited_by = \?/.test(sql) ? [] : [ROW] }),
      run: async () => ({ meta: { changes: 1 } }),
    };
    return stmt;
  };
  return {
    ASSETS: { fetch: async () => new Response('') },
    ADMIN_SECRET: 'secreto',
    DB: { prepare: makeStmt, batch: async (stmts) => Promise.all(stmts.map((s) => s.run())) },
  };
};
const call = (path, init = {}) => worker.fetch(new Request(`https://x.test${path}`, init), fakeEnv());
const adminInit = { headers: { authorization: 'Bearer secreto' } };

test('GET /api/admin/guests incluye el token de cada invitado', async () => {
  const res = await call('/api/admin/guests', adminInit);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.guests[0].token, TOKEN);
  assert.equal(body.guests[0].alias, 'ana-lopez');
});

test('el token no aparece en endpoints públicos ni en el CSV', async () => {
  const publicPaths = ['/api/config', '/api/results', '/api/guests/ana-lopez?k=' + TOKEN];
  for (const path of publicPaths) {
    const text = await (await call(path)).text();
    assert.ok(!text.includes(TOKEN), `no debe exponer el token en ${path}`);
  }
  const csv = await (await call('/api/admin/export.csv', adminInit)).text();
  assert.ok(!csv.includes(TOKEN), 'no debe exponer el token en export.csv');
});

test('las rutas admin siguen exigiendo ADMIN_SECRET', async () => {
  assert.equal((await call('/api/admin/guests')).status, 401);
});
