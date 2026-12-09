import { CHANNELS, DESSERTS, EVENT, PROTEINS, RICES, SALADS, type Option } from './config.ts';
import { parseGuest, type GuestInput } from './validation.ts';
import { json } from './http.ts';
import { adminProofRoute, allocationTotals, guestProofRoute } from './proofs.ts';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  ADMIN_SECRET?: string;
}

interface GuestRow {
  id: number;
  alias: string;
  full_name: string;
  channel: string;
  email: string | null;
  phone: string | null;
  protein_vote: string;
  dessert_vote: string;
  rice: string;
  salad: string;
  edit_token: string;
  invited_by: number | null;
  paid_cents: number;
  created_at: string;
  updated_at: string;
}

// Tope razonable para un pago registrado por la administración: $10.000.
const PAYMENT_MAX_CENTS = 1_000_000;

const isClosed = () => Date.now() >= new Date(EVENT.closesAt).getTime();

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function isAdmin(req: Request, env: Env): boolean {
  if (!env.ADMIN_SECRET) return false;
  const header = req.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') && safeEqual(header.slice(7), env.ADMIN_SECRET);
}

async function count(env: Env): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM guests').first<{ n: number }>();
  return row?.n ?? 0;
}

function publicGuest(g: GuestRow) {
  return {
    alias: g.alias,
    fullName: g.full_name,
    channel: g.channel,
    email: g.email,
    phone: g.phone,
    proteinVote: g.protein_vote,
    dessertVote: g.dessert_vote,
    rice: g.rice,
    salad: g.salad,
  };
}

// Menú y precio de la proteína elegida; null si el id no existe en el catálogo.
function menuFor(proteinId: string) {
  const p = PROTEINS.find((x) => x.id === proteinId);
  return p ? { name: p.menu, priceCents: p.price, proteinLabel: p.label } : null;
}

// Monto a pagar (precio de la proteína) y saldo: positivo = debe, negativo = a favor. Solo para administración.
// Total pagado = pago manual (paid_cents) + asignaciones de comprobantes confirmados. Las pendientes no cuentan.
function billing(g: GuestRow, totals: { confirmed: number; pending: number }) {
  const dueCents = PROTEINS.find((p) => p.id === g.protein_vote)?.price ?? 0;
  const dollars = (c: number) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;
  const paidCents = g.paid_cents + totals.confirmed;
  return {
    dueCents,
    dueDollars: dollars(dueCents),
    manualPaidCents: g.paid_cents,
    allocatedCents: totals.confirmed,
    pendingCents: totals.pending,
    paidCents,
    balanceCents: dueCents - paidCents,
  };
}

async function getConfig(env: Env) {
  const confirmed = await count(env);
  return {
    event: EVENT,
    proteins: PROTEINS,
    desserts: DESSERTS,
    rices: RICES,
    salads: SALADS,
    channels: CHANNELS,
    confirmed,
    closed: isClosed(),
  };
}

async function getResults(env: Env) {
  const { results } = await env.DB.prepare(
    'SELECT full_name, protein_vote, dessert_vote, rice, salad FROM guests ORDER BY created_at',
  ).all<Pick<GuestRow, 'full_name' | 'protein_vote' | 'dessert_vote' | 'rice' | 'salad'>>();
  const tally = (key: 'protein_vote' | 'dessert_vote' | 'rice' | 'salad', options: Option[]) =>
    options
      .map((o) => ({ id: o.id, label: o.label, detail: o.detail ?? null, votes: results.filter((r) => r[key] === o.id).length }))
      .sort((a, b) => b.votes - a.votes);
  const proteins = tally('protein_vote', PROTEINS);
  const desserts = tally('dessert_vote', DESSERTS);
  // Todas las opciones empatadas en el primer lugar; sin votos, lista vacía.
  const winners = (t: typeof proteins) => {
    const max = t[0]?.votes ?? 0;
    return max > 0 ? t.filter((o) => o.votes === max) : [];
  };
  return {
    confirmed: results.length,
    closed: isClosed(),
    proteins,
    desserts,
    rices: tally('rice', RICES),
    salads: tally('salad', SALADS),
    winners: { protein: winners(proteins), dessert: winners(desserts) },
    // Precio por menú (por persona): cada proteína es un menú del catálogo.
    menus: PROTEINS.map((p) => ({ menu: p.menu, proteinLabel: p.label, priceCents: p.price })),
  };
}

async function createGuest(req: Request, env: Env, url: URL) {
  if (isClosed()) return json({ error: 'closed', message: 'Las confirmaciones ya cerraron.' }, 403);
  // Si llegan by/k, la persona nueva se agrega bajo quien invita: ese par debe validar, o no se crea nada.
  let inviterId: number | null = null;
  if (url.searchParams.has('by') || url.searchParams.has('k')) {
    const inviter = await loadOwnGuest(url.searchParams.get('by') ?? '', url.searchParams.get('k'), env);
    if (!inviter) return json({ error: 'unauthorized' }, 401);
    inviterId = inviter.id;
  }
  const parsed = parseGuest(await req.json().catch(() => null));
  if (!parsed.ok) return json({ error: 'validation', errors: parsed.errors }, 400);
  const g = parsed.value;
  const token = newToken();
  try {
    await env.DB.prepare(
      `INSERT INTO guests (alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token, invited_by)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
    )
      .bind(g.alias, g.fullName, g.channel, g.email, g.phone, g.proteinVote, g.dessertVote, g.rice, g.salad, token, inviterId)
      .run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) {
      return json({ error: 'validation', errors: { alias: 'Ese alias ya está en uso. Prueba con otro.' } }, 409);
    }
    throw e;
  }
  return json({ alias: g.alias, token }, 201);
}

async function loadOwnGuest(alias: string, token: string | null, env: Env): Promise<GuestRow | null> {
  if (!token) return null;
  const row = await env.DB.prepare('SELECT * FROM guests WHERE alias = ?1').bind(alias).first<GuestRow>();
  return row && safeEqual(row.edit_token, token) ? row : null;
}

async function updateGuest(req: Request, env: Env, alias: string, token: string | null) {
  if (isClosed()) return json({ error: 'closed', message: 'Las confirmaciones ya cerraron.' }, 403);
  const own = await loadOwnGuest(alias, token, env);
  if (!own) return json({ error: 'not_found' }, 404);
  const parsed = parseGuest({ ...(await req.json().catch(() => ({})) as object), alias });
  if (!parsed.ok) return json({ error: 'validation', errors: parsed.errors }, 400);
  const g: GuestInput = parsed.value;
  await env.DB.prepare(
    `UPDATE guests SET full_name=?1, channel=?2, email=?3, phone=?4, protein_vote=?5, dessert_vote=?6,
       rice=?7, salad=?8, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?9`,
  )
    .bind(g.fullName, g.channel, g.email, g.phone, g.proteinVote, g.dessertVote, g.rice, g.salad, own.id)
    .run();
  return json({ ok: true });
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Registra el total pagado por una persona (centavos). Solo administración.
async function setPayment(req: Request, env: Env, alias: string) {
  const body = (await req.json().catch(() => null)) as { paidCents?: unknown } | null;
  const paid = body?.paidCents;
  if (typeof paid !== 'number' || !Number.isInteger(paid) || paid < 0 || paid > PAYMENT_MAX_CENTS) {
    return json({ error: 'validation', errors: { paidCents: 'El monto debe estar entre $0,00 y $10.000,00.' } }, 400);
  }
  const res = await env.DB.prepare('UPDATE guests SET paid_cents = ?1 WHERE alias = ?2').bind(paid, alias).run();
  if (!res.meta.changes) return json({ error: 'not_found' }, 404);
  return json({ ok: true });
}

async function adminRoutes(req: Request, env: Env, url: URL) {
  if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
  if (url.pathname === '/api/admin/guests' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM guests ORDER BY created_at').all<GuestRow>();
    const aliasById = new Map(results.map((g) => [g.id, g.alias]));
    const totals = await allocationTotals(env.DB);
    const none = { confirmed: 0, pending: 0 };
    return json({
      // El token solo sale por este endpoint admin, para que la organizadora copie el enlace personal.
      guests: results.map((g) => ({
        ...publicGuest(g),
        ...billing(g, totals.get(g.id) ?? none),
        token: g.edit_token,
        createdAt: g.created_at,
        invitedBy: g.invited_by == null ? null : aliasById.get(g.invited_by) ?? null,
      })),
    });
  }
  if (url.pathname === '/api/admin/export.csv' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM guests ORDER BY created_at').all<GuestRow>();
    const head = ['alias', 'nombre', 'canal', 'correo', 'celular', 'voto_proteina', 'voto_postre', 'arroz', 'ensalada', 'creado'];
    const rows = results.map((g) =>
      [g.alias, g.full_name, g.channel, g.email, g.phone, g.protein_vote, g.dessert_vote, g.rice, g.salad, g.created_at]
        .map(csvCell)
        .join(','),
    );
    return new Response([head.join(','), ...rows].join('\n'), {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="invitados.csv"' },
    });
  }
  const pay = url.pathname.match(/^\/api\/admin\/guests\/([a-z0-9-]+)\/payment$/);
  if (pay && req.method === 'PUT') return await setPayment(req, env, pay[1]);
  const del = url.pathname.match(/^\/api\/admin\/guests\/([a-z0-9-]+)$/);
  if (del && req.method === 'DELETE') {
    // Quien se borra puede haber invitado a otras personas: esas quedan sin invitador para no romper la clave foránea.
    // Sus asignaciones se borran en cascada; sus comprobantes subidos quedan con uploaded_by NULL.
    await env.DB.batch([
      env.DB.prepare('UPDATE guests SET invited_by = NULL WHERE invited_by = (SELECT id FROM guests WHERE alias = ?1)').bind(del[1]),
      env.DB.prepare('DELETE FROM guests WHERE alias = ?1').bind(del[1]),
    ]);
    return json({ ok: true });
  }
  if (url.pathname.startsWith('/api/admin/payment-')) {
    return (await adminProofRoute(req, env.DB, url)) ?? json({ error: 'not_found' }, 404);
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (url.pathname === '/api/config' && req.method === 'GET') return json(await getConfig(env));
      if (url.pathname === '/api/results' && req.method === 'GET') return json(await getResults(env));
      if (url.pathname === '/api/guests' && req.method === 'POST') return await createGuest(req, env, url);
      // Comprobantes del invitado: mismo enlace personal (alias + k). Nunca ve comprobantes ajenos.
      const mine = url.pathname.match(/^\/api\/guests\/([a-z0-9-]+)\/payment-proofs(\/.*)?$/);
      if (mine) {
        const g = await loadOwnGuest(mine[1], url.searchParams.get('k'), env);
        if (!g) return json({ error: 'not_found' }, 404);
        return (await guestProofRoute(req, env.DB, url, g, mine[2] ?? '')) ?? json({ error: 'not_found' }, 404);
      }
      const own = url.pathname.match(/^\/api\/guests\/([a-z0-9-]+)$/);
      if (own) {
        const token = url.searchParams.get('k');
        if (req.method === 'GET') {
          const g = await loadOwnGuest(own[1], token, env);
          if (!g) return json({ error: 'not_found' }, 404);
          // Solo las personas que este invitador agregó, con su token para que copie y envíe su enlace.
          const { results } = await env.DB.prepare('SELECT * FROM guests WHERE invited_by = ?1 ORDER BY created_at')
            .bind(g.id)
            .all<GuestRow>();
          const invitees = results.map((i) => ({ ...publicGuest(i), token: i.edit_token }));
          // menu: nombre, precio y proteína de la elección actual. Nunca datos de pagos.
          return json({ guest: publicGuest(g), menu: menuFor(g.protein_vote), closed: isClosed(), invitees });
        }
        if (req.method === 'PUT') return await updateGuest(req, env, own[1], token);
      }
      if (url.pathname.startsWith('/api/admin/')) return await adminRoutes(req, env, url);
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'server_error' }, 500);
    }
  },
};
