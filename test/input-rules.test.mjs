import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasError, ALIAS_ERROR, emailError, EMAIL_ERROR, EMAIL_LONG_ERROR, nameError, NAME_ERROR, slugify } from '../public/input-rules.js';
import { parseGuest } from '../src/validation.ts';

test('nombre: dos palabras o más, entre 3 y 80 caracteres', () => {
  assert.equal(nameError('Ana López'), null);
  assert.equal(nameError('  Ana    López  '), null);
  assert.equal(nameError('A B'), null);
  assert.equal(nameError('Ana'), NAME_ERROR);
  assert.equal(nameError(''), NAME_ERROR);
  assert.equal(nameError('   '), NAME_ERROR);
  assert.equal(nameError('Ana ' + 'x'.repeat(75)), null);
  assert.equal(nameError('Ana ' + 'x'.repeat(77)), NAME_ERROR);
});

test('alias: letras minúsculas, números y guiones, entre 3 y 40', () => {
  assert.equal(aliasError('ana-lopez'), null);
  assert.equal(aliasError('a1b'), null);
  assert.equal(aliasError('Ana López'), null, 'se normaliza como el servidor (slugify)');
  assert.equal(aliasError('ab'), ALIAS_ERROR);
  assert.equal(aliasError('a'.repeat(40)), null);
  assert.equal(aliasError('a'.repeat(41)), ALIAS_ERROR);
  assert.equal(aliasError('--'), ALIAS_ERROR);
  assert.equal(aliasError(''), ALIAS_ERROR);
});

test('slugify coincide con el de src/validation.ts en tildes y espacios', () => {
  assert.equal(slugify('María José Pérez'), 'maria-jose-perez');
  assert.equal(slugify('  Ana  López '), 'ana-lopez');
});

test('correo: obligatorio, formato y máximo 120, sin espacios al borde', () => {
  assert.equal(emailError('ana@mail.com'), null);
  assert.equal(emailError('  Ana@Mail.com  '), null);
  assert.equal(emailError('ana@mail'), EMAIL_ERROR);
  assert.equal(emailError('a b@c.co'), EMAIL_ERROR);
  assert.equal(emailError(''), EMAIL_ERROR);
  assert.equal(emailError(undefined), EMAIL_ERROR);
  assert.equal(emailError('a'.repeat(115) + '@b.co'), null);
  assert.equal(emailError('a'.repeat(116) + '@b.co'), EMAIL_LONG_ERROR);
});

test('nombre, alias y correo coinciden con parseGuest del servidor', () => {
  const base = {
    fullName: 'Ana López', alias: 'ana-lopez', channel: 'email', email: 'a@b.co',
    proteinVote: 'lomo-res', dessertVote: 'tiramisu', rice: 'pesto', salad: 'rusa',
  };
  const cases = [
    ['fullName', 'Ana', nameError],
    ['fullName', 'Ana López', nameError],
    ['fullName', 'Ana ' + 'x'.repeat(77), nameError],
    ['alias', 'ab', aliasError],
    ['alias', 'ana-lopez', aliasError],
    ['email', 'ana@mail', emailError],
    ['email', 'ana@mail.com', emailError],
    ['email', 'a'.repeat(116) + '@b.co', emailError],
  ];
  for (const [field, value, rule] of cases) {
    const server = parseGuest({ ...base, [field]: value });
    const serverFails = !server.ok && Boolean(server.errors[field]);
    assert.equal(rule(value) !== null, serverFails, `${field}=${JSON.stringify(value).slice(0, 30)}`);
  }
});
