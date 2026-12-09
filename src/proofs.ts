import { PROTEINS } from './config.ts';
import { json } from './http.ts';

// Comprobantes de transferencia.
// - El invitado solo sube la imagen: queda 'pendiente' y sin monto, fecha ni referencia.
// - Administración completa los datos (PATCH), confirma (exige monto) o rechaza (la imagen se conserva).
// - Solo los confirmados cuentan para el total pagado, y solo cuando tienen asignaciones.

export const MAX_IMAGE_BYTES = 350 * 1024;
export const MAX_UPLOADS_PER_GUEST = 3;
const MAX_AMOUNT_CENTS = 1_000_000;
const MAX_PAYER_LENGTH = 80;
const MAX_REFERENCE_LENGTH = 60;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export interface GuestRef {
  id: number;
  alias: string;
  full_name: string;
}

interface ProofRow {
  id: number;
  payer_name: string;
  amount_cents: number | null;
  paid_on: string | null;
  reference: string | null;
  status: string;
  created_at: string;
  uploaded_by: number | null;
  uploaded_alias?: string | null;
  payer_alias?: string | null;
}

interface AllocationRow {
  id: number;
  proof_id: number;
  amount_cents: number;
  alias: string;
  full_name: string;
}

export interface TargetRow {
  id: number;
  alias: string;
  full_name: string;
  protein_vote: string;
  paid_cents: number;
  invited_by: number | null;
}

type Db = D1Database;

const dueCentsOf = (proteinId: string) => PROTEINS.find((p) => p.id === proteinId)?.price ?? 0;

// Tipo real del archivo según sus primeros bytes. Así no se sirve como imagen algo que no lo es.
export function sniffMime(b: Uint8Array): string | null {
  const at = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'image/png';
  if (b.length >= 12 && at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Lee el cuerpo binario de la subida y valida tamaño, tipo declarado y contenido real.
async function readImage(req: Request): Promise<{ ok: true; bytes: ArrayBuffer; mime: string } | { ok: false; res: Response }> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) return { ok: false, res: json({ error: 'too_large' }, 413) };
  const mime = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME.includes(mime)) {
    return { ok: false, res: json({ error: 'validation', errors: { image: 'Sube una imagen JPG, PNG o WebP.' } }, 400) };
  }
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_IMAGE_BYTES) return { ok: false, res: json({ error: 'too_large' }, 413) };
  if (bytes.byteLength === 0 || sniffMime(new Uint8Array(bytes)) !== mime) {
    return { ok: false, res: json({ error: 'validation', errors: { image: 'El archivo no es una imagen JPG, PNG o WebP válida.' } }, 400) };
  }
  return { ok: true, bytes, mime };
}

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Datos de una subida de administración. El monto es opcional (sin monto queda pendiente hasta completarlo); si viene, debe ser válido.
export function parseProofFields(url: URL, payer: string | null) {
  const errors: Record<string, string> = {};
  const name = (payer ?? '').trim();
  if (name.length < 1 || name.length > MAX_PAYER_LENGTH) errors.payer = `El nombre de quien pagó debe tener entre 1 y ${MAX_PAYER_LENGTH} caracteres.`;
  const amountRaw = (url.searchParams.get('amountCents') ?? '').trim();
  let amountCents: number | null = null;
  if (amountRaw !== '') {
    const n = /^\d+$/.test(amountRaw) ? Number(amountRaw) : NaN;
    if (n >= 1 && n <= MAX_AMOUNT_CENTS) amountCents = n;
    else errors.amountCents = 'El monto debe estar entre $0,01 y $10.000,00.';
  }
  const paidOn = url.searchParams.get('paidOn')?.trim() || null;
  if (paidOn && !isIsoDate(paidOn)) errors.paidOn = 'La fecha debe tener formato AAAA-MM-DD.';
  const reference = url.searchParams.get('reference')?.trim() || null;
  if (reference && reference.length > MAX_REFERENCE_LENGTH) errors.reference = `La referencia no puede pasar de ${MAX_REFERENCE_LENGTH} caracteres.`;
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, value: { payer: name, amountCents, paidOn, reference } };
}

// Cambios parciales de administración (PATCH). Solo se validan los campos enviados; null/"" en fecha o referencia los borra.
export function parseProofPatch(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false as const, errors: { body: 'Envía los datos a cambiar.' } };
  const b = body as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const value: { payer?: string; amountCents?: number; paidOn?: string | null; reference?: string | null } = {};
  if (!['payerName', 'amountCents', 'paidOn', 'reference'].some((k) => k in b)) errors.body = 'Envía al menos un dato a cambiar.';
  if ('payerName' in b) {
    const n = typeof b.payerName === 'string' ? b.payerName.trim() : '';
    if (n.length < 1 || n.length > MAX_PAYER_LENGTH) errors.payerName = `El nombre de quien pagó debe tener entre 1 y ${MAX_PAYER_LENGTH} caracteres.`;
    else value.payer = n;
  }
  if ('amountCents' in b) {
    const a = b.amountCents;
    if (typeof a === 'number' && Number.isInteger(a) && a >= 1 && a <= MAX_AMOUNT_CENTS) value.amountCents = a;
    else errors.amountCents = 'El monto debe ser un entero entre 1 y 1000000 centavos.';
  }
  if ('paidOn' in b) {
    if (b.paidOn === null || b.paidOn === '') value.paidOn = null;
    else if (typeof b.paidOn === 'string' && isIsoDate(b.paidOn)) value.paidOn = b.paidOn;
    else errors.paidOn = 'La fecha debe tener formato AAAA-MM-DD.';
  }
  if ('reference' in b) {
    const r = typeof b.reference === 'string' ? b.reference.trim() : b.reference;
    if (r === null || r === '') value.reference = null;
    else if (typeof r === 'string' && r.length <= MAX_REFERENCE_LENGTH) value.reference = r;
    else errors.reference = `La referencia no puede pasar de ${MAX_REFERENCE_LENGTH} caracteres.`;
  }
  return Object.keys(errors).length ? { ok: false as const, errors } : { ok: true as const, value };
}

async function storeProof(
  db: Db,
  fields: { payer: string; amountCents: number | null; paidOn: string | null; reference: string | null },
  img: { bytes: ArrayBuffer; mime: string },
  status: 'pendiente' | 'confirmado',
  uploadedBy: number | null,
  payerGuestId: number | null = null,
): Promise<Response> {
  const sha = await sha256Hex(img.bytes);
  try {
    const res = await db
      .prepare(
        `INSERT INTO payment_proofs (payer_name, amount_cents, paid_on, reference, sha256, mime, image, status, uploaded_by, payer_guest_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
      )
      .bind(fields.payer, fields.amountCents, fields.paidOn, fields.reference, sha, img.mime, img.bytes, status, uploadedBy, payerGuestId)
      .run();
    return json({ id: res.meta.last_row_id, status }, 201);
  } catch (e) {
    // Mismo comprobante (mismos bytes): el hash es único.
    if (String(e).includes('UNIQUE')) return json({ error: 'already_uploaded', message: 'Ese comprobante ya estaba subido.' }, 409);
    throw e;
  }
}

// Subida de administración. Con monto queda confirmada; sin monto queda pendiente hasta que se complete y confirme.
export async function adminUpload(req: Request, db: Db, url: URL): Promise<Response> {
  const f = parseProofFields(url, url.searchParams.get('payer'));
  if (!f.ok) return json({ error: 'validation', errors: f.errors }, 400);
  // guestAlias (opcional): la persona a la que corresponde, aunque aún no tenga monto. Debe existir.
  let payerGuestId: number | null = null;
  const alias = (url.searchParams.get('guestAlias') ?? '').trim();
  if (alias) {
    const row = await db.prepare('SELECT id FROM guests WHERE alias = ?1').bind(alias).first<{ id: number }>();
    if (!row) return json({ error: 'validation', errors: { guestAlias: 'Esa persona no existe.' } }, 400);
    payerGuestId = row.id;
  }
  const img = await readImage(req);
  if (!img.ok) return img.res;
  return storeProof(db, f.value, img, f.value.amountCents === null ? 'pendiente' : 'confirmado', null, payerGuestId);
}

// Subida de un invitado: solo la imagen. Queda pendiente, sin monto, y cuenta para el límite mientras no esté rechazada.
export async function guestUpload(req: Request, db: Db, g: GuestRef): Promise<Response> {
  const n = (await db
    .prepare("SELECT COUNT(*) AS n FROM payment_proofs WHERE uploaded_by = ?1 AND status <> 'rechazado'")
    .bind(g.id)
    .first<{ n: number }>())?.n ?? 0;
  if (n >= MAX_UPLOADS_PER_GUEST) {
    return json({ error: 'limit_reached', message: `Ya tienes ${MAX_UPLOADS_PER_GUEST} comprobantes en revisión o confirmados; no se pueden subir más.` }, 429);
  }
  const img = await readImage(req);
  if (!img.ok) return img.res;
  return storeProof(db, { payer: g.full_name, amountCents: null, paidOn: null, reference: null }, img, 'pendiente', g.id);
}

// Asignación de un comprobante a una persona. Topes: no pasar el monto del comprobante ni lo que la persona debe.
// "Debe" descuenta también las asignaciones pendientes, para no prometer dos veces el mismo pago.
export async function insertAllocation(
  db: Db,
  proof: { id: number; amount_cents: number | null; status: string },
  target: TargetRow,
  amountRaw: unknown,
): Promise<Response> {
  if (proof.status === 'rechazado') return json({ error: 'comprobante_rechazado', message: 'Un comprobante rechazado no se puede asignar.' }, 400);
  if (proof.amount_cents === null) return json({ error: 'falta_monto', message: 'Primero completa el monto del comprobante.' }, 400);
  if (typeof amountRaw !== 'number' || !Number.isInteger(amountRaw) || amountRaw < 1 || amountRaw > MAX_AMOUNT_CENTS) {
    return json({ error: 'validation', errors: { amountCents: 'El monto debe estar entre $0,01 y $10.000,00.' } }, 400);
  }
  const onProof = await db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payment_allocations WHERE proof_id = ?1').bind(proof.id).first<{ total: number }>();
  if ((onProof?.total ?? 0) + amountRaw > proof.amount_cents) {
    return json({ error: 'excede_monto', message: 'Esa asignación supera el monto que queda sin asignar en el comprobante.' }, 400);
  }
  const onTarget = await db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payment_allocations WHERE guest_id = ?1').bind(target.id).first<{ total: number }>();
  const owed = dueCentsOf(target.protein_vote) - target.paid_cents - (onTarget?.total ?? 0);
  if (amountRaw > owed) return json({ error: 'excede_deuda', message: 'Esa asignación supera lo que esa persona aún debe.' }, 400);
  try {
    const res = await db
      .prepare('INSERT INTO payment_allocations (proof_id, guest_id, amount_cents) VALUES (?1, ?2, ?3)')
      .bind(proof.id, target.id, amountRaw)
      .run();
    return json({ id: res.meta.last_row_id }, 201);
  } catch (e) {
    if (String(e).includes('UNIQUE')) return json({ error: 'already_allocated', message: 'Esa persona ya tiene una asignación en este comprobante.' }, 409);
    throw e;
  }
}

async function parseAllocationBody(req: Request): Promise<{ ok: true; alias: string; amountCents: unknown } | { ok: false; res: Response }> {
  const body = (await req.json().catch(() => null)) as { guestAlias?: unknown; amountCents?: unknown } | null;
  if (!body || typeof body.guestAlias !== 'string' || !body.guestAlias) {
    return { ok: false, res: json({ error: 'validation', errors: { guestAlias: 'Elige a quién corresponde el pago.' } }, 400) };
  }
  return { ok: true, alias: body.guestAlias, amountCents: body.amountCents };
}

async function loadProof(db: Db, id: number) {
  return db
    .prepare('SELECT id, amount_cents, uploaded_by, status FROM payment_proofs WHERE id = ?1')
    .bind(id)
    .first<{ id: number; amount_cents: number | null; uploaded_by: number | null; status: string }>();
}

async function loadTarget(db: Db, alias: string): Promise<TargetRow | null> {
  return db
    .prepare('SELECT id, alias, full_name, protein_vote, paid_cents, invited_by FROM guests WHERE alias = ?1')
    .bind(alias)
    .first<TargetRow>();
}

// Totales por invitado para administración: confirmadas (cuentan para pagado) y pendientes (informativo).
export async function allocationTotals(db: Db): Promise<Map<number, { confirmed: number; pending: number }>> {
  const { results } = await db
    .prepare(
      `SELECT a.guest_id AS guest_id,
              SUM(CASE WHEN p.status = 'confirmado' THEN a.amount_cents ELSE 0 END) AS confirmed,
              SUM(CASE WHEN p.status = 'pendiente' THEN a.amount_cents ELSE 0 END) AS pending
       FROM payment_allocations a JOIN payment_proofs p ON p.id = a.proof_id
       GROUP BY a.guest_id`,
    )
    .all<{ guest_id: number; confirmed: number; pending: number }>();
  return new Map(results.map((r) => [r.guest_id, { confirmed: r.confirmed, pending: r.pending }]));
}

// Sin monto, "sin asignar" no se puede calcular: va null.
function shapeProofs(proofs: ProofRow[], allocs: AllocationRow[]) {
  return proofs.map((p) => {
    const mine = allocs.filter((a) => a.proof_id === p.id);
    const allocated = mine.reduce((sum, a) => sum + a.amount_cents, 0);
    return {
      id: p.id,
      payerName: p.payer_name,
      amountCents: p.amount_cents,
      paidOn: p.paid_on,
      reference: p.reference,
      status: p.status,
      createdAt: p.created_at,
      allocations: mine.map((a) => ({ id: a.id, guestAlias: a.alias, guestName: a.full_name, amountCents: a.amount_cents })),
      unallocatedCents: p.amount_cents === null ? null : p.amount_cents - allocated,
    };
  });
}

const PROOF_COLUMNS = 'p.id, p.payer_name, p.amount_cents, p.paid_on, p.reference, p.status, p.created_at, p.uploaded_by';

async function adminList(db: Db) {
  const { results: proofs } = await db
    .prepare(
      `SELECT ${PROOF_COLUMNS}, u.alias AS uploaded_alias, pg.alias AS payer_alias FROM payment_proofs p
       LEFT JOIN guests u ON u.id = p.uploaded_by
       LEFT JOIN guests pg ON pg.id = p.payer_guest_id ORDER BY p.created_at, p.id`,
    )
    .all<ProofRow>();
  const { results: allocs } = await db
    .prepare('SELECT a.id, a.proof_id, a.amount_cents, g.alias, g.full_name FROM payment_allocations a JOIN guests g ON g.id = a.guest_id ORDER BY a.id')
    .all<AllocationRow>();
  return json({
    proofs: shapeProofs(proofs, allocs).map((p) => {
      const row = proofs.find((r) => r.id === p.id);
      return { ...p, uploadedByAlias: row?.uploaded_alias ?? null, payerAlias: row?.payer_alias ?? null };
    }),
  });
}

// Lista propia del invitado: sin imagen, sin montos ni asignaciones. Solo dice si ya tiene monto.
async function guestList(db: Db, g: GuestRef) {
  const { results } = await db
    .prepare('SELECT id, status, created_at, amount_cents FROM payment_proofs WHERE uploaded_by = ?1 ORDER BY created_at, id')
    .bind(g.id)
    .all<{ id: number; status: string; created_at: string; amount_cents: number | null }>();
  const counted = results.filter((r) => r.status !== 'rechazado').length;
  return json({
    uploadsLeft: Math.max(0, MAX_UPLOADS_PER_GUEST - counted),
    proofs: results.map((r) => ({
      id: r.id,
      status: r.status,
      createdAt: r.created_at,
      hasAmount: r.amount_cents !== null,
      imagePath: `/api/guests/${g.alias}/payment-proofs/${r.id}/image`,
    })),
  });
}

async function imageResponse(db: Db, id: number, ownerId: number | null): Promise<Response> {
  const row = await db.prepare('SELECT mime, image, uploaded_by FROM payment_proofs WHERE id = ?1').bind(id).first<{ mime: string; image: ArrayBuffer | number[]; uploaded_by: number | null }>();
  // Para invitados: si el comprobante es de otra persona, se responde como si no existiera.
  if (!row || (ownerId !== null && row.uploaded_by !== ownerId)) return json({ error: 'not_found' }, 404);
  // D1 puede entregar el BLOB como ArrayBuffer o como array de bytes (local): se normaliza a Uint8Array para que el cuerpo tenga bytes.
  return new Response(new Uint8Array(row.image as ArrayBuffer | number[]), {
    headers: { 'content-type': row.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
  });
}

// Completar datos (PATCH). Sin monto no se puede confirmar, y no se puede bajar el monto por debajo de lo ya asignado.
async function patchProof(req: Request, db: Db, id: number): Promise<Response> {
  const proof = await loadProof(db, id);
  if (!proof) return json({ error: 'not_found' }, 404);
  const parsed = parseProofPatch(await req.json().catch(() => null));
  if (!parsed.ok) return json({ error: 'validation', errors: parsed.errors }, 400);
  const v = parsed.value;
  if (v.amountCents !== undefined) {
    const onProof = await db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payment_allocations WHERE proof_id = ?1').bind(id).first<{ total: number }>();
    if ((onProof?.total ?? 0) > v.amountCents) {
      return json({ error: 'excede_monto', message: 'El monto nuevo es menor que lo que ya está asignado a personas.' }, 400);
    }
  }
  const sets: string[] = [];
  const args: unknown[] = [];
  const add = (col: string, val: unknown) => { args.push(val); sets.push(`${col} = ?${args.length}`); };
  if (v.payer !== undefined) add('payer_name', v.payer);
  if (v.amountCents !== undefined) add('amount_cents', v.amountCents);
  if (v.paidOn !== undefined) add('paid_on', v.paidOn);
  if (v.reference !== undefined) add('reference', v.reference);
  args.push(id);
  await db.prepare(`UPDATE payment_proofs SET ${sets.join(', ')} WHERE id = ?${args.length}`).bind(...args).run();
  return json({ ok: true });
}

// Confirmar: exige monto. Solo a partir de ahí las asignaciones cuentan para el total pagado.
async function confirmProof(db: Db, id: number): Promise<Response> {
  const proof = await loadProof(db, id);
  if (!proof) return json({ error: 'not_found' }, 404);
  if (proof.amount_cents === null) return json({ error: 'falta_monto', message: 'Completa el monto antes de confirmar.' }, 400);
  await db.prepare("UPDATE payment_proofs SET status = 'confirmado' WHERE id = ?1").bind(id).run();
  return json({ ok: true });
}

// Rechazar: no cuenta para el pago, y sus asignaciones se quitan. La imagen y el registro se conservan para auditoría.
async function rejectProof(db: Db, id: number): Promise<Response> {
  if (!(await loadProof(db, id))) return json({ error: 'not_found' }, 404);
  await db.batch([
    db.prepare('DELETE FROM payment_allocations WHERE proof_id = ?1').bind(id),
    db.prepare("UPDATE payment_proofs SET status = 'rechazado' WHERE id = ?1").bind(id),
  ]);
  return json({ ok: true });
}

// Borra el comprobante y sus asignaciones en un lote explícito (no depende de que las claves foráneas estén activas).
async function deleteProof(db: Db, id: number): Promise<Response> {
  if (!(await loadProof(db, id))) return json({ error: 'not_found' }, 404);
  await db.batch([
    db.prepare('DELETE FROM payment_allocations WHERE proof_id = ?1').bind(id),
    db.prepare('DELETE FROM payment_proofs WHERE id = ?1').bind(id),
  ]);
  return json({ ok: true });
}

// Rutas de administración bajo /api/admin/payment-*. Devuelve null si la ruta no es de comprobantes.
export async function adminProofRoute(req: Request, db: Db, url: URL): Promise<Response | null> {
  const path = url.pathname;
  const m = (re: RegExp) => path.match(re);
  if (path === '/api/admin/payment-proofs') {
    if (req.method === 'GET') return adminList(db);
    if (req.method === 'POST') return adminUpload(req, db, url);
    return null;
  }
  let x = m(/^\/api\/admin\/payment-proofs\/(\d+)\/image$/);
  if (x && req.method === 'GET') return imageResponse(db, Number(x[1]), null);
  x = m(/^\/api\/admin\/payment-proofs\/(\d+)\/allocations$/);
  if (x && req.method === 'POST') {
    const proof = await loadProof(db, Number(x[1]));
    if (!proof) return json({ error: 'not_found' }, 404);
    const body = await parseAllocationBody(req);
    if (!body.ok) return body.res;
    const target = await loadTarget(db, body.alias);
    if (!target) return json({ error: 'validation', errors: { guestAlias: 'Esa persona no existe.' } }, 400);
    return insertAllocation(db, proof, target, body.amountCents);
  }
  x = m(/^\/api\/admin\/payment-proofs\/(\d+)\/confirm$/);
  if (x && req.method === 'POST') return confirmProof(db, Number(x[1]));
  x = m(/^\/api\/admin\/payment-proofs\/(\d+)\/reject$/);
  if (x && req.method === 'POST') return rejectProof(db, Number(x[1]));
  x = m(/^\/api\/admin\/payment-proofs\/(\d+)$/);
  if (x && req.method === 'PATCH') return patchProof(req, db, Number(x[1]));
  if (x && req.method === 'DELETE') return deleteProof(db, Number(x[1]));
  x = m(/^\/api\/admin\/payment-allocations\/(\d+)$/);
  if (x && req.method === 'DELETE') {
    const res = await db.prepare('DELETE FROM payment_allocations WHERE id = ?1').bind(Number(x[1])).run();
    if (!res.meta.changes) return json({ error: 'not_found' }, 404);
    return json({ ok: true });
  }
  return null;
}

// Borrado por el invitado: solo su comprobante y solo mientras esté pendiente (aún no revisado).
// Ajeno o inexistente → 404 (no se revela que existe). Ya confirmado o rechazado → 409 already_reviewed.
export async function guestDeleteOwn(db: Db, g: GuestRef, id: number): Promise<Response> {
  const proof = await loadProof(db, id);
  if (!proof || proof.uploaded_by !== g.id) return json({ error: 'not_found' }, 404);
  if (proof.status !== 'pendiente') {
    return json({ error: 'already_reviewed', message: 'Solo puedes borrar un comprobante mientras no esté revisado.' }, 409);
  }
  await db.batch([
    db.prepare('DELETE FROM payment_allocations WHERE proof_id = ?1').bind(id),
    db.prepare('DELETE FROM payment_proofs WHERE id = ?1').bind(id),
  ]);
  return json({ ok: true });
}

// Rutas del invitado con su enlace personal (alias + k). `rest` es lo que sigue a /payment-proofs.
// Subir, listar los suyos, ver su imagen y borrar los que aún están pendientes. No hay montos ni asignaciones para el invitado.
export async function guestProofRoute(req: Request, db: Db, _url: URL, g: GuestRef, rest: string): Promise<Response | null> {
  if (rest === '') {
    if (req.method === 'GET') return guestList(db, g);
    if (req.method === 'POST') return guestUpload(req, db, g);
    return null;
  }
  const x = rest.match(/^\/(\d+)\/image$/);
  if (x && req.method === 'GET') return imageResponse(db, Number(x[1]), g.id);
  const d = rest.match(/^\/(\d+)$/);
  if (d && req.method === 'DELETE') return guestDeleteOwn(db, g, Number(d[1]));
  return null;
}
