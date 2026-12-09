import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGuestsCsv, csvCell, printColWidths, printNoWrap } from '../public/admin-export.js';

test('csvCell: deja los valores simples tal cual y escapa comillas, comas y saltos de línea', () => {
  assert.equal(csvCell('Ana López'), 'Ana López');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('dice "hola"'), '"dice ""hola"""');
  assert.equal(csvCell('línea1\nlínea2'), '"línea1\nlínea2"');
});

test('buildGuestsCsv: solo las columnas dadas, en su orden, con encabezados', () => {
  const cols = [
    { key: 'nombre', label: 'Nombre y Apellido' },
    { key: 'proteina', label: 'Proteína' },
  ];
  const rows = [
    { nombre: 'Ana López', contacto: 'ana@mail.com', proteina: 'Lomo, res' },
    { nombre: 'Luis "Lucho" Paz', contacto: '', proteina: 'Pavo' },
  ];
  assert.equal(
    buildGuestsCsv(cols, rows),
    'Nombre y Apellido,Proteína\nAna López,"Lomo, res"\n"Luis ""Lucho"" Paz",Pavo',
  );
});

test('buildGuestsCsv: sin invitados devuelve solo el encabezado', () => {
  assert.equal(buildGuestsCsv([{ key: 'nombre', label: 'Nombre y Apellido' }], []), 'Nombre y Apellido');
});

test('printColWidths: un ancho por columna visible; con pocas columnas los mínimos siguen igual', () => {
  const all = ['nombre', 'contacto', 'proteina', 'postre', 'arroz', 'ensalada', 'invitado', 'precio', 'pagado', 'saldo']
    .map((key) => ({ key }));
  const widths = printColWidths(all);
  assert.equal(widths.length, all.length);
  assert.equal(widths.reduce((a, b) => a + b, 0), 268);
  assert.deepEqual(printColWidths([{ key: 'nombre' }, { key: 'precio' }]), [40, 20]);
  assert.deepEqual(printColWidths([{ key: 'columna-nueva' }]), [24]);
});

test('printNoWrap: contacto y montos no se parten; nombre y comidas sí pueden partirse en espacios', () => {
  for (const k of ['contacto', 'precio', 'pagado', 'saldo']) assert.equal(printNoWrap(k), true, k);
  for (const k of ['nombre', 'proteina', 'postre', 'arroz', 'ensalada', 'invitado']) assert.equal(printNoWrap(k), false, k);
});
