import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { makeD1 } from './d1-sqlite.mjs';

const ADMIN = { authorization: 'Bearer secreto' };
const MAX = 350 * 1024;

// Lomo 1350, pollo 1250, pavo 1350. Bruno lo agregó Ana.
async function setup() {
  const DB = makeD1();
  const add = (g) =>
    DB.prepare(
      `INSERT INTO guests (alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token, invited_by, paid_cents)
       VALUES (?1, ?2, 'email', ?3, NULL, ?4, 'tiramisu', 'pesto', 'rusa', ?5, ?6, ?7)`,
    )
      .bind(g.alias, g.name, `${g.alias}@mail.com`, g.protein, g.token, g.invitedBy ?? null, g.paid ?? 0)
      .run()
      .then((r) => r.meta.last_row_id);
  await add({ alias: 'ana-lopez', name: 'Ana López', protein: 'lomo-res', token: 'tok-ana' });
  await add({ alias: 'bruno-perez', name: 'Bruno Pérez', protein: 'pollo-cordon-bleu', token: 'tok-bruno', invitedBy: 1 });
  await add({ alias: 'carla-ruiz', name: 'Carla Ruiz', protein: 'pechuga-pavo', token: 'tok-carla' });
  const env = { ASSETS: { fetch: async () => new Response('') }, ADMIN_SECRET: 'secreto', DB };
  return { env, DB };
}

// Imagen falsa con la cabecera correcta del tipo. El relleno depende de seed para que el hash cambie.
function fakeImage(mime, size = 2048, seed = 1) {
  const heads = {
    'image/jpeg': [0xff, 0xd8, 0xff, 0xe0],
    'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    'image/webp': [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
  };
  const out = new Uint8Array(size);
  out.set(heads[mime]);
  for (let i = heads[mime].length; i < size; i++) out[i] = (i * 31 + seed) & 0xff;
  return out;
}

const call = (env, path, init = {}) => worker.fetch(new Request(`https://x.test${path}`, init), env);
const qs = (o) => new URLSearchParams(o).toString();
const upload = (env, path, bytes, mime, headers = {}) =>
  call(env, path, { method: 'POST', headers: { 'content-type': mime, ...headers }, body: bytes });
const adminUpload = (env, params, bytes = fakeImage('image/png', 2048, 1), mime = 'image/png') =>
  upload(env, `/api/admin/payment-proofs?${qs(params)}`, bytes, mime, ADMIN);
const guestUpload = (env, alias, token, bytes = fakeImage('image/jpeg', 2048, 7), query = '') =>
  upload(env, `/api/guests/${alias}/payment-proofs?k=${token}${query ? `&${query}` : ''}`, bytes, 'image/jpeg');
const adminJson = (env, path, method = 'GET', body) =>
  call(env, path, { method, headers: { ...ADMIN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
const guestGet = (env, alias, token, rest = '') => call(env, `/api/guests/${alias}/payment-proofs${rest}${rest ? (rest.includes('?') ? '&' : '?') : '?'}k=${token}`);
const adminGuests = async (env) => (await (await adminJson(env, '/api/admin/guests')).json()).guests;
const adminProofs = async (env) => (await (await adminJson(env, '/api/admin/payment-proofs')).json()).proofs;
const byAlias = (list) => Object.fromEntries(list.map((g) => [g.alias, g]));
const count = (DB, table) => DB._raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const allocate = (env, proofId, guestAlias, amountCents) =>
  adminJson(env, `/api/admin/payment-proofs/${proofId}/allocations`, 'POST', { guestAlias, amountCents });
const patch = (env, id, body) => adminJson(env, `/api/admin/payment-proofs/${id}`, 'PATCH', body);

// --- Administración: subida y lista ---

test('admin sube un comprobante con todos los datos: 201, la lista no trae la imagen y la imagen vuelve con su tipo y sin caché', async () => {
  const { env } = await setup();
  const bytes = fakeImage('image/png', 4000, 3);
  const res = await adminUpload(env, { payer: 'Ana López', amountCents: 2000, paidOn: '2026-12-08', reference: 'TRX-1' }, bytes);
  assert.equal(res.status, 201);
  const { id, status } = await res.json();
  assert.equal(status, 'confirmado');

  const [p] = await adminProofs(env);
  assert.deepEqual(
    [p.id, p.payerName, p.amountCents, p.paidOn, p.reference, p.status, p.unallocatedCents, p.uploadedByAlias],
    [id, 'Ana López', 2000, '2026-12-08', 'TRX-1', 'confirmado', 2000, null],
  );
  assert.ok(!('image' in p), 'la lista no trae bytes');

  const img = await call(env, `/api/admin/payment-proofs/${id}/image`, { headers: ADMIN });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal(img.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), bytes);
});

test('la imagen sale con sus bytes aunque D1 entregue el BLOB como array de números (caso local de Wrangler)', async () => {
  const { env, DB } = await setup();
  const bytes = fakeImage('image/png', 500, 11);
  const id = (await (await adminUpload(env, { payer: 'Ana', amountCents: 100 }, bytes)).json()).id;
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => {
    const stmt = prepare(sql);
    if (!/SELECT mime, image/.test(sql)) return stmt;
    return { ...stmt, bind: (...a) => {
      const b = stmt.bind(...a);
      return { ...b, first: async () => { const r = await b.first(); return r && { ...r, image: Array.from(new Uint8Array(r.image)) }; } };
    } };
  };
  const img = await call(env, `/api/admin/payment-proofs/${id}/image`, { headers: ADMIN });
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), bytes);
});

test('mime no permitido, contenido que no coincide y cuerpo vacío dan 400', async () => {
  const { env } = await setup();
  const p = { payer: 'Ana', amountCents: 100 };
  assert.equal((await adminUpload(env, p, fakeImage('image/png'), 'image/gif')).status, 400);
  assert.equal((await adminUpload(env, p, fakeImage('image/jpeg'), 'image/png')).status, 400, 'jpeg declarado como png');
  assert.equal((await adminUpload(env, p, new Uint8Array(0), 'image/png')).status, 400);
  assert.equal((await adminUpload(env, p, fakeImage('image/webp'), 'image/webp')).status, 201, 'webp válido sí pasa');
});

test('tope de 350 KB: exactamente 350 KB pasa; un byte más responde 413', async () => {
  const { env } = await setup();
  assert.equal((await adminUpload(env, { payer: 'Ana', amountCents: 100 }, fakeImage('image/png', MAX, 2))).status, 201);
  const res = await adminUpload(env, { payer: 'Ana', amountCents: 100 }, fakeImage('image/png', MAX + 1, 5));
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error, 'too_large');
});

test('el mismo archivo dos veces responde 409 already_uploaded y no duplica', async () => {
  const { env, DB } = await setup();
  const bytes = fakeImage('image/png', 3000, 9);
  assert.equal((await adminUpload(env, { payer: 'Ana', amountCents: 100 }, bytes)).status, 201);
  const again = await adminUpload(env, { payer: 'Ana', amountCents: 100 }, bytes);
  assert.equal(again.status, 409);
  assert.equal((await again.json()).error, 'already_uploaded');
  assert.equal(count(DB, 'payment_proofs'), 1);
});

test('datos inválidos de la subida de administración dan 400 con el campo señalado', async () => {
  const { env } = await setup();
  const cases = [
    [{ payer: 'Ana', amountCents: 0 }, 'amountCents'],
    [{ payer: 'Ana', amountCents: 1000001 }, 'amountCents'],
    [{ payer: 'Ana', amountCents: '13.5' }, 'amountCents'],
    [{ amountCents: 100 }, 'payer'],
    [{ payer: 'x'.repeat(81), amountCents: 100 }, 'payer'],
    [{ payer: 'Ana', amountCents: 100, paidOn: '2026-02-30' }, 'paidOn'],
    [{ payer: 'Ana', amountCents: 100, reference: 'r'.repeat(61) }, 'reference'],
  ];
  for (const [params, field] of cases) {
    const res = await adminUpload(env, params);
    assert.equal(res.status, 400, `debe rechazar ${JSON.stringify(params).slice(0, 60)}`);
    assert.ok((await res.json()).errors[field], `error en ${field}`);
  }
});

test('todas las rutas de comprobantes de administración exigen ADMIN_SECRET', async () => {
  const { env } = await setup();
  const id = (await (await adminUpload(env, { payer: 'Ana', amountCents: 500 })).json()).id;
  const none = [
    ['/api/admin/payment-proofs'],
    [`/api/admin/payment-proofs/${id}/image`],
    [`/api/admin/payment-proofs/${id}/confirm`, 'POST'],
    [`/api/admin/payment-proofs/${id}/reject`, 'POST'],
    [`/api/admin/payment-proofs/${id}/allocations`, 'POST'],
    [`/api/admin/payment-proofs/${id}`, 'PATCH'],
    [`/api/admin/payment-proofs/${id}`, 'DELETE'],
    ['/api/admin/payment-allocations/1', 'DELETE'],
  ];
  for (const [path, method = 'GET'] of none) {
    assert.equal((await call(env, path, { method })).status, 401, `${method} ${path} sin clave`);
  }
});

// --- Administración: asignaciones y total pagado ---

test('admin asigna dentro del monto y de la deuda; rechaza exceder el comprobante, la deuda y duplicados', async () => {
  const { env, DB } = await setup();
  const proofId = (await (await adminUpload(env, { payer: 'Ana', amountCents: 2000 })).json()).id;

  assert.equal((await allocate(env, proofId, 'ana-lopez', 1000)).status, 201);
  const debt = await allocate(env, proofId, 'ana-lopez', 400);
  assert.equal(debt.status, 400);
  assert.equal((await debt.json()).error, 'excede_deuda');

  const over = await allocate(env, proofId, 'carla-ruiz', 1100);
  assert.equal(over.status, 400);
  assert.equal((await over.json()).error, 'excede_monto');

  const dup = await allocate(env, proofId, 'ana-lopez', 100);
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).error, 'already_allocated');

  assert.equal((await allocate(env, proofId, 'nadie-existe', 100)).status, 400, 'alias inexistente');
  assert.equal((await allocate(env, proofId, 'carla-ruiz', 0)).status, 400, 'monto 0');

  assert.equal((await allocate(env, proofId, 'carla-ruiz', 1000)).status, 201);
  assert.equal((await adminProofs(env))[0].unallocatedCents, 0);
  assert.equal(count(DB, 'payment_allocations'), 2);
});

test('quitar una asignación la devuelve a sin asignar; segunda vez responde 404', async () => {
  const { env } = await setup();
  const proofId = (await (await adminUpload(env, { payer: 'Ana', amountCents: 1000 })).json()).id;
  const allocId = (await (await allocate(env, proofId, 'ana-lopez', 600)).json()).id;
  assert.equal((await call(env, `/api/admin/payment-allocations/${allocId}`, { method: 'DELETE', headers: ADMIN })).status, 200);
  assert.equal((await adminProofs(env))[0].unallocatedCents, 1000);
  assert.equal((await call(env, `/api/admin/payment-allocations/${allocId}`, { method: 'DELETE', headers: ADMIN })).status, 404);
});

test('total pagado = pago manual + asignaciones confirmadas, sin doble conteo', async () => {
  const { env, DB } = await setup();
  DB._raw.prepare('UPDATE guests SET paid_cents = 500 WHERE alias = ?').run('ana-lopez');
  const proofId = (await (await adminUpload(env, { payer: 'Ana', amountCents: 1000 })).json()).id;
  await allocate(env, proofId, 'ana-lopez', 850);
  const ana = byAlias(await adminGuests(env))['ana-lopez'];
  assert.equal(ana.dueCents, 1350);
  assert.equal(ana.manualPaidCents, 500);
  assert.equal(ana.allocatedCents, 850);
  assert.equal(ana.paidCents, 1350, 'paid_cents (500) + asignación (850), una sola vez');
  assert.equal(ana.balanceCents, 0);
});

test('la lista de administración muestra alias y nombre de cada asignación', async () => {
  const { env } = await setup();
  const id = (await (await adminUpload(env, { payer: 'Carla', amountCents: 1350 })).json()).id;
  await allocate(env, id, 'carla-ruiz', 1350);
  const [p] = await adminProofs(env);
  assert.deepEqual(p.allocations.map((a) => [a.guestAlias, a.guestName, a.amountCents]), [['carla-ruiz', 'Carla Ruiz', 1350]]);
});

test('borrar un comprobante borra sus asignaciones en el mismo lote', async () => {
  const { env, DB } = await setup();
  const id = (await (await adminUpload(env, { payer: 'Ana', amountCents: 1000 })).json()).id;
  await allocate(env, id, 'ana-lopez', 300);
  assert.equal((await call(env, `/api/admin/payment-proofs/${id}`, { method: 'DELETE', headers: ADMIN })).status, 200);
  assert.equal(count(DB, 'payment_proofs'), 0);
  assert.equal(count(DB, 'payment_allocations'), 0);
  assert.equal((await call(env, `/api/admin/payment-proofs/${id}`, { method: 'DELETE', headers: ADMIN })).status, 404);
});

test('borrar un invitado borra sus asignaciones (cascada) y el comprobante vuelve a quedar sin asignar', async () => {
  const { env, DB } = await setup();
  const id = (await (await adminUpload(env, { payer: 'Ana', amountCents: 2000 })).json()).id;
  await allocate(env, id, 'bruno-perez', 1000);
  assert.equal((await call(env, '/api/admin/guests/bruno-perez', { method: 'DELETE', headers: ADMIN })).status, 200);
  assert.equal(count(DB, 'payment_allocations'), 0);
  assert.equal((await adminProofs(env))[0].unallocatedCents, 2000);
  assert.equal(count(DB, 'payment_proofs'), 1, 'el comprobante se conserva');
});

// --- Invitado: solo sube la imagen ---

test('el invitado sube solo la imagen: 201 pendiente, sin monto, fecha ni referencia; el pagador es su nombre', async () => {
  const { env } = await setup();
  const res = await guestUpload(env, 'ana-lopez', 'tok-ana');
  assert.equal(res.status, 201);
  const { id, status } = await res.json();
  assert.equal(status, 'pendiente');
  const [p] = await adminProofs(env);
  assert.deepEqual([p.id, p.payerName, p.amountCents, p.paidOn, p.reference, p.status, p.uploadedByAlias], [id, 'Ana López', null, null, null, 'pendiente', 'ana-lopez']);
  assert.equal(p.unallocatedCents, null, 'sin monto no hay sin asignar');
});

test('los montos que pase el invitado en la URL se ignoran: el comprobante sigue sin monto', async () => {
  const { env } = await setup();
  const res = await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2048, 40), 'amountCents=9999&paidOn=2026-12-01&reference=X');
  assert.equal(res.status, 201);
  const [p] = await adminProofs(env);
  assert.equal(p.amountCents, null);
  assert.equal(p.paidOn, null);
  assert.equal(p.reference, null);
});

test('cada invitado puede tener como máximo 3 comprobantes en revisión o confirmados; uno rechazado libera su hueco', async () => {
  const { env } = await setup();
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const res = await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 20 + i));
    assert.equal(res.status, 201);
    ids.push((await res.json()).id);
  }
  const fourth = await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 99));
  assert.equal(fourth.status, 429);
  assert.equal((await fourth.json()).error, 'limit_reached');
  assert.equal((await guestUpload(env, 'bruno-perez', 'tok-bruno')).status, 201, 'el límite es por persona');

  assert.equal((await adminJson(env, `/api/admin/payment-proofs/${ids[0]}/reject`, 'POST')).status, 200);
  assert.equal((await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 100))).status, 201, 'rechazado no cuenta para el límite');
});

test('la lista propia no trae montos, asignaciones ni personas; solo estado, si tiene monto y la ruta de la imagen', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  await guestUpload(env, 'bruno-perez', 'tok-bruno'); // de Bruno: no debe aparecer
  const body = await (await guestGet(env, 'ana-lopez', 'tok-ana')).json();
  assert.equal(body.proofs.length, 1);
  assert.deepEqual(
    { id: body.proofs[0].id, status: body.proofs[0].status, hasAmount: body.proofs[0].hasAmount, imagePath: body.proofs[0].imagePath },
    { id, status: 'pendiente', hasAmount: false, imagePath: `/api/guests/ana-lopez/payment-proofs/${id}/image` },
  );
  assert.equal(body.uploadsLeft, 2);
  const text = JSON.stringify(body);
  for (const word of ['amountCents', 'allocations', 'targets', 'unallocated', 'paidCents', 'payerName', 'pendingCents']) {
    assert.ok(!text.includes(word), `la lista propia no debe traer ${word}`);
  }
});

test('el invitado no puede asignar: la ruta de asignación no existe para él', async () => {
  const { env, DB } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  const res = await call(env, `/api/guests/ana-lopez/payment-proofs/${id}/allocations?k=tok-ana`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ guestAlias: 'ana-lopez', amountCents: 100 }),
  });
  assert.equal(res.status, 404);
  assert.equal(count(DB, 'payment_allocations'), 0);
});

test('la imagen de un comprobante ajeno no se ve: 404 para invitados; sí para administración con clave', async () => {
  const { env } = await setup();
  const adminId = (await (await adminUpload(env, { payer: 'Ana', amountCents: 500 })).json()).id;
  const bruno = (await (await guestUpload(env, 'bruno-perez', 'tok-bruno')).json()).id;
  assert.equal((await call(env, `/api/guests/ana-lopez/payment-proofs/${adminId}/image?k=tok-ana`)).status, 404, 'comprobante de administración');
  assert.equal((await call(env, `/api/guests/ana-lopez/payment-proofs/${bruno}/image?k=tok-ana`)).status, 404, 'comprobante de otro invitado');
  assert.equal((await call(env, `/api/guests/ana-lopez/payment-proofs/${bruno}/image?k=mal`)).status, 404, 'token incorrecto');
  assert.equal((await call(env, `/api/admin/payment-proofs/${bruno}/image`, { headers: ADMIN })).status, 200, 'la administración sí');
  assert.equal((await call(env, `/api/admin/payment-proofs/${bruno}/image`)).status, 401, 'sin clave no');
  assert.equal((await call(env, `/api/guests/bruno-perez/payment-proofs/${bruno}/image?k=tok-bruno`)).status, 200, 'la propia sí');
});

// --- Administración: completar datos, confirmar y rechazar ---

test('admin completa monto y fecha de un comprobante de invitado; PATCH parcial no toca lo demás', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  assert.equal((await patch(env, id, { amountCents: 1350, paidOn: '2026-12-09', reference: 'REF-9' })).status, 200);
  let [p] = await adminProofs(env);
  assert.deepEqual([p.amountCents, p.paidOn, p.reference, p.payerName, p.status], [1350, '2026-12-09', 'REF-9', 'Ana López', 'pendiente']);
  assert.equal((await patch(env, id, { payerName: 'Ana M. López' })).status, 200);
  [p] = await adminProofs(env);
  assert.deepEqual([p.payerName, p.amountCents, p.paidOn], ['Ana M. López', 1350, '2026-12-09']);
  assert.equal((await patch(env, id, { paidOn: null, reference: '' })).status, 200);
  [p] = await adminProofs(env);
  assert.deepEqual([p.paidOn, p.reference], [null, null], 'null o vacío borra la fecha y la referencia');
});

test('PATCH rechaza datos inválidos con 400 y no cambia nada', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  const bad = [
    [{ amountCents: 0 }, 'amountCents'],
    [{ amountCents: 1000001 }, 'amountCents'],
    [{ amountCents: 13.5 }, 'amountCents'],
    [{ amountCents: null }, 'amountCents'],
    [{ paidOn: '2026-02-30' }, 'paidOn'],
    [{ reference: 'r'.repeat(61) }, 'reference'],
    [{ payerName: '   ' }, 'payerName'],
    [{ unknown: 1 }, 'body'],
    [[], 'body'],
  ];
  for (const [body, field] of bad) {
    const res = await patch(env, id, body);
    assert.equal(res.status, 400, `debe rechazar ${JSON.stringify(body)}`);
    assert.ok((await res.json()).errors[field], `error en ${field}`);
  }
  const [p] = await adminProofs(env);
  assert.equal(p.amountCents, null);
  assert.equal((await patch(env, 999, { amountCents: 100 })).status, 404);
});

test('no se puede bajar el monto por debajo de lo ya asignado', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  await patch(env, id, { amountCents: 1350 });
  await allocate(env, id, 'ana-lopez', 1000);
  const res = await patch(env, id, { amountCents: 900 });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'excede_monto');
});

test('no se puede confirmar sin monto (falta_monto); con monto sí', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  const no = await adminJson(env, `/api/admin/payment-proofs/${id}/confirm`, 'POST');
  assert.equal(no.status, 400);
  assert.equal((await no.json()).error, 'falta_monto');
  await patch(env, id, { amountCents: 1350 });
  assert.equal((await adminJson(env, `/api/admin/payment-proofs/${id}/confirm`, 'POST')).status, 200);
  assert.equal((await adminProofs(env))[0].status, 'confirmado');
});

test('no se puede asignar un comprobante sin monto', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  const res = await allocate(env, id, 'ana-lopez', 500);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'falta_monto');
});

test('confirmado suma al total tras asignar; pendiente no baja el saldo', async () => {
  const { env } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  await patch(env, id, { amountCents: 1350, paidOn: '2026-12-09' });
  assert.equal((await allocate(env, id, 'ana-lopez', 1350)).status, 201);
  let ana = byAlias(await adminGuests(env))['ana-lopez'];
  assert.equal(ana.pendingCents, 1350);
  assert.equal(ana.allocatedCents, 0);
  assert.equal(ana.balanceCents, 1350, 'pendiente no baja el saldo');

  assert.equal((await adminJson(env, `/api/admin/payment-proofs/${id}/confirm`, 'POST')).status, 200);
  ana = byAlias(await adminGuests(env))['ana-lopez'];
  assert.equal(ana.allocatedCents, 1350, 'al confirmar suma una sola vez');
  assert.equal(ana.pendingCents, 0);
  assert.equal(ana.balanceCents, 0);
});

test('rechazado no suma: se quitan sus asignaciones, la imagen se conserva y no admite nuevas asignaciones', async () => {
  const { env, DB } = await setup();
  const bytes = fakeImage('image/jpeg', 2048, 7);
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana', bytes)).json()).id;
  await patch(env, id, { amountCents: 1000 });
  await allocate(env, id, 'ana-lopez', 1000);
  assert.equal((await adminJson(env, `/api/admin/payment-proofs/${id}/reject`, 'POST')).status, 200);

  const [p] = await adminProofs(env);
  assert.equal(p.status, 'rechazado');
  assert.deepEqual(p.allocations, []);
  assert.equal(count(DB, 'payment_allocations'), 0);
  const ana = byAlias(await adminGuests(env))['ana-lopez'];
  assert.equal(ana.allocatedCents, 0);
  assert.equal(ana.balanceCents, 1350);

  const img = await call(env, `/api/admin/payment-proofs/${id}/image`, { headers: ADMIN });
  assert.equal(img.status, 200, 'la imagen se conserva para auditoría');
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), bytes);
  assert.equal((await allocate(env, id, 'ana-lopez', 100)).status, 400, 'no se puede asignar un rechazado');
  assert.equal((await call(env, `/api/guests/ana-lopez/payment-proofs/${id}/image?k=tok-ana`)).status, 200, 'el invitado ve su propia imagen rechazada');
});

test('la administración borra el rechazado cuando quiera', async () => {
  const { env, DB } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  await adminJson(env, `/api/admin/payment-proofs/${id}/reject`, 'POST');
  assert.equal((await call(env, `/api/admin/payment-proofs/${id}`, { method: 'DELETE', headers: ADMIN })).status, 200);
  assert.equal(count(DB, 'payment_proofs'), 0);
});

// --- Rutas públicas ---

test('la ficha pública, la configuración y los resultados no traen comprobantes ni asignaciones', async () => {
  const { env } = await setup();
  const id = (await (await adminUpload(env, { payer: 'Ana', amountCents: 500 })).json()).id;
  await allocate(env, id, 'ana-lopez', 500);
  const forbidden = ['payment', 'payer', 'alloc', 'proof', 'image', 'paidCents', 'balanceCents', 'pendingCents'];
  for (const path of ['/api/config', '/api/results', '/api/guests/ana-lopez?k=tok-ana']) {
    const text = await (await call(env, path)).text();
    for (const word of forbidden) assert.ok(!text.includes(word), `${path} no debe traer ${word}`);
  }
});

// --- Invitado: borrar su propio comprobante mientras esté pendiente ---

const guestDelete = (env, alias, token, id) => call(env, `/api/guests/${alias}/payment-proofs/${id}?k=${token}`, { method: 'DELETE' });

test('el invitado borra su propio comprobante pendiente: 200, desaparece con su imagen y libera un cupo', async () => {
  const { env, DB } = await setup();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await (await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 60 + i))).json()).id);
  assert.equal((await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 70))).status, 429, 'con 3 no cabe otro');

  const res = await guestDelete(env, 'ana-lopez', 'tok-ana', ids[1]);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
  assert.equal(count(DB, 'payment_proofs'), 2, 'se borra la fila y con ella la imagen');
  assert.equal((await call(env, `/api/guests/ana-lopez/payment-proofs/${ids[1]}/image?k=tok-ana`)).status, 404, 'la imagen ya no existe');
  assert.equal((await guestGet(env, 'ana-lopez', 'tok-ana').then((r) => r.json())).uploadsLeft, 1, 'la lista cuenta un cupo libre');
  assert.equal((await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 71))).status, 201, 'el cupo liberado se puede usar');
});

test('el invitado no puede borrar comprobantes ajenos: 404, y el ajeno sigue', async () => {
  const { env, DB } = await setup();
  const bruno = (await (await guestUpload(env, 'bruno-perez', 'tok-bruno')).json()).id;
  const adminId = (await (await adminUpload(env, { payer: 'Ana', amountCents: 500 })).json()).id;
  assert.equal((await guestDelete(env, 'ana-lopez', 'tok-ana', bruno)).status, 404, 'de otro invitado');
  assert.equal((await guestDelete(env, 'ana-lopez', 'tok-ana', adminId)).status, 404, 'subido por administración');
  assert.equal((await guestDelete(env, 'ana-lopez', 'mal', bruno)).status, 404, 'token incorrecto');
  assert.equal(count(DB, 'payment_proofs'), 2, 'nada se borró');
});

test('el invitado no puede borrar un comprobante ya revisado: 409 para confirmado y para rechazado', async () => {
  const { env, DB } = await setup();
  const confirmed = (await (await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 80))).json()).id;
  await patch(env, confirmed, { amountCents: 1000 });
  await adminJson(env, `/api/admin/payment-proofs/${confirmed}/confirm`, 'POST');
  const rejected = (await (await guestUpload(env, 'ana-lopez', 'tok-ana', fakeImage('image/jpeg', 2000, 81))).json()).id;
  await adminJson(env, `/api/admin/payment-proofs/${rejected}/reject`, 'POST');

  for (const id of [confirmed, rejected]) {
    const res = await guestDelete(env, 'ana-lopez', 'tok-ana', id);
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, 'already_reviewed');
  }
  assert.equal(count(DB, 'payment_proofs'), 2, 'los revisados se conservan');
});

test('borrar sin clave o sin enlace personal no hace nada: 404', async () => {
  const { env, DB } = await setup();
  const id = (await (await guestUpload(env, 'ana-lopez', 'tok-ana')).json()).id;
  assert.equal((await call(env, `/api/guests/ana-lopez/payment-proofs/${id}`, { method: 'DELETE' })).status, 404);
  assert.equal(count(DB, 'payment_proofs'), 1);
});

// --- Administración: subida sin monto ---

test('admin sube sin monto: queda pendiente y sin asignar; después se completa, se confirma y suma', async () => {
  const { env } = await setup();
  const res = await adminUpload(env, { payer: 'Ana López' });
  assert.equal(res.status, 201);
  const { id, status } = await res.json();
  assert.equal(status, 'pendiente');
  let [p] = await adminProofs(env);
  assert.deepEqual([p.amountCents, p.unallocatedCents, p.status], [null, null, 'pendiente']);

  assert.equal((await adminJson(env, `/api/admin/payment-proofs/${id}/confirm`, 'POST')).status, 400, 'no se confirma sin monto');
  assert.equal((await patch(env, id, { amountCents: 1350 })).status, 200);
  assert.equal((await adminJson(env, `/api/admin/payment-proofs/${id}/confirm`, 'POST')).status, 200);
  [p] = await adminProofs(env);
  assert.deepEqual([p.amountCents, p.status], [1350, 'confirmado']);
});

test('admin sube con monto no válido: 400 aunque el monto sea opcional', async () => {
  const { env } = await setup();
  const res = await adminUpload(env, { payer: 'Ana', amountCents: 0 });
  assert.equal(res.status, 400);
  assert.ok((await res.json()).errors.amountCents);
});

// --- Administración: comprobante ligado a una persona (aunque aún no tenga monto) ---

test('la subida desde el ⋮ liga el comprobante a la persona aunque no tenga monto; alias inexistente da 400', async () => {
  const { env } = await setup();
  const res = await adminUpload(env, { payer: 'Ana López', guestAlias: 'ana-lopez' });
  assert.equal(res.status, 201);
  let [p] = await adminProofs(env);
  assert.deepEqual([p.status, p.amountCents, p.payerAlias], ['pendiente', null, 'ana-lopez']);
  assert.equal(p.allocations.length, 0);

  const bad = await adminUpload(env, { payer: 'Nadie', guestAlias: 'nadie-existe' }, fakeImage('image/png', 2048, 52));
  assert.equal(bad.status, 400);
  assert.ok((await bad.json()).errors.guestAlias);
  assert.equal((await adminProofs(env)).length, 1, 'no se guardó nada');
});

test('una subida de administración sin persona no tiene payerAlias', async () => {
  const { env } = await setup();
  await adminUpload(env, { payer: 'Transferencia', amountCents: 500 });
  const [p] = await adminProofs(env);
  assert.equal(p.payerAlias, null);
});

// --- Pago sin comprobante: el monto se suma al pago manual y cambia el saldo ---

test('pago sin comprobante: el monto se registra en el saldo (paid_cents) y se suma al pago anterior', async () => {
  const { env } = await setup();
  const put = (paidCents) => call(env, '/api/admin/guests/ana-lopez/payment', {
    method: 'PUT',
    headers: { ...ADMIN, 'content-type': 'application/json' },
    body: JSON.stringify({ paidCents }),
  });
  // El diálogo "Asignación y pago" suma el monto al total manual que ya tiene la persona (500 + 850 = 1350).
  assert.equal((await put(500)).status, 200);
  assert.equal((await put(500 + 850)).status, 200);
  const ana = byAlias(await adminGuests(env))['ana-lopez'];
  assert.equal(ana.manualPaidCents, 1350);
  assert.equal(ana.paidCents, 1350);
  assert.equal(ana.balanceCents, 0, 'Ana debe 1350 y quedó pagada');
});

// --- Registrar pago desde "Asignación y pago": solo imagen, solo monto, o imagen y monto ---

test('solo imagen desde el ⋮: 201 pendiente sin monto, aparece en la lista de la persona y su imagen se ve (200)', async () => {
  const { env } = await setup();
  const bytes = fakeImage('image/webp', 3000, 61);
  const res = await adminUpload(env, { payer: 'Ana López', guestAlias: 'ana-lopez' }, bytes, 'image/webp');
  assert.equal(res.status, 201);
  const { id, status } = await res.json();
  assert.equal(status, 'pendiente');
  const [p] = await adminProofs(env);
  assert.deepEqual([p.id, p.amountCents, p.status, p.payerAlias], [id, null, 'pendiente', 'ana-lopez']);
  const img = await call(env, `/api/admin/payment-proofs/${id}/image`, { headers: ADMIN });
  assert.equal(img.status, 200, 'la imagen sin monto se puede ver');
  assert.equal(img.headers.get('content-type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), bytes);
});

test('imagen y monto ligados a una persona: confirmado y asignable por ese monto', async () => {
  const { env } = await setup();
  const res = await adminUpload(env, { payer: 'Ana López', amountCents: 1350, guestAlias: 'ana-lopez' });
  assert.equal(res.status, 201);
  const { id, status } = await res.json();
  assert.equal(status, 'confirmado');
  assert.equal((await allocate(env, id, 'ana-lopez', 1350)).status, 201);
  const [p] = await adminProofs(env);
  assert.deepEqual([p.payerAlias, p.unallocatedCents, p.allocations.map((a) => a.guestAlias)], ['ana-lopez', 0, ['ana-lopez']]);
});

test('sin imagen ni monto no se guarda nada: 400 y ninguna fila', async () => {
  const { env, DB } = await setup();
  const res = await call(env, '/api/admin/payment-proofs?payer=Ana', { method: 'POST', headers: ADMIN });
  assert.equal(res.status, 400);
  assert.equal(count(DB, 'payment_proofs'), 0);
});

test('el ID visible del comprobante es su id de base de datos (el que devuelve la API)', async () => {
  const { env } = await setup();
  const id = (await (await adminUpload(env, { payer: 'Ana', amountCents: 500 })).json()).id;
  const [p] = await adminProofs(env);
  assert.equal(p.id, id);
});
