import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasFromName, normalizePhone, parseGuest } from '../src/validation.ts';

test('alias nombre-apellido sin tildes', () => {
  assert.equal(aliasFromName('María José Pérez Ñúñez'), 'maria-nunez');
  assert.equal(aliasFromName('Ana López'), 'ana-lopez');
});

test('celular ecuatoriano', () => {
  assert.equal(normalizePhone('099 652 5627'), '0996525627');
  assert.equal(normalizePhone('+593 99 652 5627'), '0996525627');
  assert.equal(normalizePhone('12345'), null);
});

const base = {
  fullName: 'Ana López', alias: '', channel: 'email', email: 'a@b.co',
  proteinVote: 'lomo-res', dessertVote: 'tiramisu', rice: 'pesto', salad: 'rusa',
};

test('formulario válido', () => {
  const r = parseGuest(base);
  assert.equal(r.ok, true);
  assert.equal(r.value.alias, 'ana-lopez');
});

test('campos obligatorios', () => {
  const r = parseGuest({ ...base, fullName: 'Ana', email: '', proteinVote: 'x', rice: '' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['email', 'fullName', 'proteinVote', 'rice']);
});

test('whatsapp exige celular válido', () => {
  assert.equal(parseGuest({ ...base, channel: 'whatsapp', phone: '123' }).ok, false);
  assert.equal(parseGuest({ ...base, channel: 'whatsapp', phone: '0996525627' }).ok, true);
});
