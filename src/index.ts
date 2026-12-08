import { CHANNELS, DESSERTS, EVENT, PROTEINS, RICES, SALADS } from './config.ts';
import { parseGuest, type GuestInput } from './validation.ts';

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
  created_at: string;
  updated_at: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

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
    available: Math.max(0, EVENT.capacity - confirmed),
    closed: isClosed(),
  };
}

async function getResults(env: Env) {
  const { results } = await env.DB.prepare(
    'SELECT full_name, protein_vote, dessert_vote, rice, salad FROM guests ORDER BY created_at',
  ).all<Pick<GuestRow, 'full_name' | 'protein_vote' | 'dessert_vote' | 'rice' | 'salad'>>();
  const tally = (key: 'protein_vote' | 'dessert_vote' | 'rice' | 'salad', options: { id: string; label: string }[]) =>
    options
      .map((o) => ({ id: o.id, label: o.label, votes: results.filter((r) => r[key] === o.id).length }))
      .sort((a, b) => b.votes - a.votes);
  const proteins = tally('protein_vote', PROTEINS);
  const desserts = tally('dessert_vote', DESSERTS);
  const winner = (t: typeof proteins) => (t[0] && t[0].votes > 0 ? t[0] : null);
  return {
    confirmed: results.length,
    capacity: EVENT.capacity,
    closed: isClosed(),
    proteins,
    desserts,
    rices: tally('rice', RICES),
    salads: tally('salad', SALADS),
    winners: { protein: winner(proteins), dessert: winner(desserts) },
  };
}

async function createGuest(req: Request, env: Env) {
  if (isClosed()) return json({ error: 'closed', message: 'Las confirmaciones ya cerraron.' }, 403);
  const parsed = parseGuest(await req.json().catch(() => null));
  if (!parsed.ok) return json({ error: 'validation', errors: parsed.errors }, 400);
  const g = parsed.value;
  const token = newToken();
  // Un solo INSERT condicional evita pasar del cupo si dos personas confirman a la vez.
  try {
    const res = await env.DB.prepare(
      `INSERT INTO guests (alias, full_name, channel, email, phone, protein_vote, dessert_vote, rice, salad, edit_token)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
       WHERE (SELECT COUNT(*) FROM guests) < ?11`,
    )
      .bind(g.alias, g.fullName, g.channel, g.email, g.phone, g.proteinVote, g.dessertVote, g.rice, g.salad, token, EVENT.capacity)
      .run();
    if (res.meta.changes === 0) return json({ error: 'full', message: 'Ya no quedan cupos disponibles.' }, 409);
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

async function adminRoutes(req: Request, env: Env, url: URL) {
  if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
  if (url.pathname === '/api/admin/guests' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM guests ORDER BY created_at').all<GuestRow>();
    return json({
      capacity: EVENT.capacity,
      // El token solo sale por este endpoint admin, para que la organizadora copie el enlace personal.
      guests: results.map((g) => ({ ...publicGuest(g), token: g.edit_token, createdAt: g.created_at })),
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
  const del = url.pathname.match(/^\/api\/admin\/guests\/([a-z0-9-]+)$/);
  if (del && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM guests WHERE alias = ?1').bind(del[1]).run();
    return json({ ok: true });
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
      if (url.pathname === '/api/guests' && req.method === 'POST') return await createGuest(req, env);
      const own = url.pathname.match(/^\/api\/guests\/([a-z0-9-]+)$/);
      if (own) {
        const token = url.searchParams.get('k');
        if (req.method === 'GET') {
          const g = await loadOwnGuest(own[1], token, env);
          return g ? json({ guest: publicGuest(g), closed: isClosed() }) : json({ error: 'not_found' }, 404);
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
