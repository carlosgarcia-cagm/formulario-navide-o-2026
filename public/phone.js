// Lógica pura del celular ecuatoriano para WhatsApp (sin DOM).
// Debe mantenerse alineada con normalizePhone en src/validation.ts.

export const PHONE_ERROR = 'Ingresa un celular de 10 dígitos (09XXXXXXXX).';

const COUNTRY = '593';

// Dígitos locales. Convierte +593 / 593 a 0 + número local cuando corresponde.
function localDigits(raw) {
  const s = String(raw ?? '').trim();
  const d = s.replace(/\D/g, '');
  const withCountry = d.startsWith(COUNTRY) && d.length > COUNTRY.length && (s.startsWith('+') || d.length > 10);
  return withCountry ? `0${d.slice(COUNTRY.length)}` : d;
}

// Devuelve 09XXXXXXXX si el texto es un celular válido; si no, null.
export function toLocalPhone(raw) {
  const d = localDigits(raw);
  return /^09\d{8}$/.test(d) ? d : null;
}

export function isValidPhone(raw) {
  return toLocalPhone(raw) !== null;
}

// Número para wa.me: 593 + los 9 dígitos sin el 0 inicial (09XXXXXXXX → 5939XXXXXXXX). null si no es válido.
export function toWhatsappNumber(raw) {
  const local = toLocalPhone(raw);
  return local ? `${COUNTRY}${local.slice(1)}` : null;
}

// Texto mostrado en el campo mientras se escribe: grupos 3-3-4, máximo 10 dígitos.
export function maskPhone(raw) {
  const s = String(raw ?? '');
  // Mientras se escribe "+593" se conserva el "+" hasta que llegue el primer dígito local.
  if (/^\s*\+/.test(s) && COUNTRY.startsWith(s.replace(/\D/g, ''))) return `+${s.replace(/\D/g, '')}`;
  const d = localDigits(s).slice(0, 10);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 10)].filter(Boolean).join(' ');
}
