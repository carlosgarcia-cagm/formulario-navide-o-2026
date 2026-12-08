import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGuestsCsv, csvCell } from '../public/admin-export.js';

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
