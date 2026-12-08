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
