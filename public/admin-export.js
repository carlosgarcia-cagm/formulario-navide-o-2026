// Generador CSV de la exportación de administración (sin DOM, para poder probarlo).
// Formato igual al CSV que antes generaba el servidor: separador coma, sin BOM, sin salto final,
// campos con coma, comilla o salto de línea entre comillas dobles (las comillas internas se duplican).

export function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// columns: [{ key, label }] en el orden a exportar. rows: objetos { [key]: valor }.
export function buildGuestsCsv(columns, rows) {
  const head = columns.map((c) => csvCell(c.label));
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(','));
  return [head.join(','), ...body].join('\n');
}

// Ancho mínimo (mm) por columna en el PDF A4 horizontal (273 mm útiles). Las columnas cortas (dinero, contacto)
// no se parten; las de texto (nombre, comidas) quedan con su mínimo y el resto del ancho se reparte.
// Con todas las columnas suman 268 mm (cabe en 273 mm). Claves desconocidas reciben 24 mm.
const PRINT_MIN_MM = { nombre: 40, contacto: 42, proteina: 24, postre: 24, arroz: 22, ensalada: 24, invitado: 26, precio: 20, pagado: 20, saldo: 26 };
export function printColWidths(columns) {
  return columns.map((c) => PRINT_MIN_MM[c.key] ?? 24);
}

// Campos de la tarjeta de un invitado que se muestran: las columnas no ocultas, en su orden.
// La columna fija (nombre y apellido) no entra: va en el encabezado de la tarjeta y siempre se ve.
export function cardFieldKeys(columns, hidden) {
  return columns.filter((c) => !c.fixed && !hidden.has(c.key)).map((c) => c.key);
}

// Columnas que no deben partirse dentro de la palabra ni de la cifra (monto, contacto).
const PRINT_NOWRAP = new Set(['contacto', 'precio', 'pagado', 'saldo']);
export function printNoWrap(key) {
  return PRINT_NOWRAP.has(key);
}
