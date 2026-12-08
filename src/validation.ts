import { CHANNELS, DESSERTS, PROTEINS, RICES, SALADS } from './config.ts';

export interface GuestInput {
  fullName: string;
  alias: string;
  channel: 'email' | 'whatsapp';
  email: string | null;
  phone: string | null;
  proteinVote: string;
  dessertVote: string;
  rice: string;
  salad: string;
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function aliasFromName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  return slugify(last ? `${first} ${last}` : first);
}

export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+5939\d{8}$/.test(digits)) return `0${digits.slice(4)}`;
  if (/^5939\d{8}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^09\d{8}$/.test(digits)) return digits;
  return null;
}

const has = (list: { id: string }[], id: unknown) => list.some((o) => o.id === id);

export function parseGuest(body: unknown): { ok: true; value: GuestInput } | { ok: false; errors: Record<string, string> } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

  const fullName = str(b.fullName).replace(/\s+/g, ' ');
  if (fullName.length < 3 || fullName.length > 80 || fullName.split(' ').length < 2) {
    errors.fullName = 'Ingresa tu nombre y apellido.';
  }

  const alias = slugify(str(b.alias) || aliasFromName(fullName));
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(alias) || alias.length < 3 || alias.length > 40) {
    errors.alias = 'El alias debe tener entre 3 y 40 caracteres (letras, números y guiones).';
  }

  const channel = str(b.channel);
  if (!CHANNELS.some((c) => c.id === channel)) errors.channel = 'Elige cómo recibir tu enlace.';

  let email: string | null = str(b.email).toLowerCase() || null;
  let phone: string | null = null;
  if (channel === 'email') {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
      errors.email = 'Ingresa un correo válido.';
    }
  } else if (channel === 'whatsapp') {
    phone = normalizePhone(str(b.phone));
    if (!phone) errors.phone = 'Ingresa un celular de 10 dígitos (09XXXXXXXX).';
    email = null;
  }

  if (!has(PROTEINS, b.proteinVote)) errors.proteinVote = 'Vota por una proteína.';
  if (!has(DESSERTS, b.dessertVote)) errors.dessertVote = 'Vota por un postre.';
  if (!has(RICES, b.rice)) errors.rice = 'Elige tu arroz.';
  if (!has(SALADS, b.salad)) errors.salad = 'Elige tu ensalada.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      fullName,
      alias,
      channel: channel as GuestInput['channel'],
      email,
      phone,
      proteinVote: b.proteinVote as string,
      dessertVote: b.dessertVote as string,
      rice: b.rice as string,
      salad: b.salad as string,
    },
  };
}
