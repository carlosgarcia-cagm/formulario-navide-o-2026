// Reglas de entrada para nombre, alias y correo (sin DOM).
// Mismas reglas y textos que src/validation.ts: el servidor sigue siendo la fuente de verdad.
// Cada función devuelve el texto de error o null si el valor es válido.

export const NAME_ERROR = 'Ingresa tu nombre y apellido.';
export const ALIAS_ERROR = 'El alias debe tener entre 3 y 40 caracteres (letras, números y guiones).';
export const EMAIL_ERROR = 'Ingresa un correo válido.';
export const EMAIL_LONG_ERROR = 'El correo es demasiado largo.';

export function slugify(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

// Nombre: dos palabras o más, entre 3 y 80 caracteres (espacios internos colapsados).
export function nameError(value) {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 80 || name.split(' ').length < 2) return NAME_ERROR;
  return null;
}

// Alias: se normaliza igual que el servidor (slugify) y debe ser letras minúsculas, números y guiones, 3-40.
export function aliasError(value) {
  const alias = slugify(String(value ?? '').trim());
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(alias) || alias.length < 3 || alias.length > 40) return ALIAS_ERROR;
  return null;
}

// Correo: obligatorio, máximo 120 caracteres y formato usuario@dominio.ext (sin espacios).
export function emailError(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return EMAIL_ERROR;
  if (email.length > 120) return EMAIL_LONG_ERROR;
  return null;
}
