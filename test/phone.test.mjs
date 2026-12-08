import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidPhone, maskPhone, PHONE_ERROR, toLocalPhone, toWhatsappNumber } from '../public/phone.js';
import { normalizePhone } from '../src/validation.ts';

test('máscara 3-3-4 solo con dígitos', () => {
  assert.equal(maskPhone('0996525627'), '099 652 5627');
  assert.equal(maskPhone('099 652 5627'), '099 652 5627');
  assert.equal(maskPhone('09a9b'), '099');
  assert.equal(maskPhone('0996'), '099 6');
  assert.equal(maskPhone(''), '');
  assert.equal(maskPhone(null), '');
});

test('máximo 10 dígitos', () => {
  assert.equal(maskPhone('09965256271'), '099 652 5627');
  assert.equal(maskPhone('099652562799'), '099 652 5627');
});

test('pegado con +593 o 593 se convierte a 09XXXXXXXX', () => {
  assert.equal(maskPhone('+593 99 652 5627'), '099 652 5627');
  assert.equal(maskPhone('593996525627'), '099 652 5627');
  assert.equal(toLocalPhone('+593 99 652 5627'), '0996525627');
  assert.equal(toLocalPhone('593996525627'), '0996525627');
});

test('escribiendo +593 se conserva el prefijo hasta el primer dígito local', () => {
  assert.equal(maskPhone('+'), '+');
  assert.equal(maskPhone('+5'), '+5');
  assert.equal(maskPhone('+593'), '+593');
  assert.equal(maskPhone('+5939'), '09');
  assert.equal(toLocalPhone('+593'), null);
});

test('validación: exactamente 10 dígitos que empiezan por 09', () => {
  assert.equal(isValidPhone('099 652 5627'), true);
  assert.equal(isValidPhone('0996525627'), true);
  assert.equal(isValidPhone('0196525627'), false);
  assert.equal(isValidPhone('099652562'), false);
  assert.equal(isValidPhone('09965256271'), false);
  assert.equal(isValidPhone(''), false);
  assert.equal(isValidPhone(undefined), false);
});

test('wa.me: 09XXXXXXXX → 593 + 9 dígitos sin el 0', () => {
  assert.equal(toWhatsappNumber('0996525627'), '593996525627');
  assert.equal(toWhatsappNumber('099 652 5627'), '593996525627');
});

test('wa.me: +593 / 593 se normalizan antes de convertir', () => {
  assert.equal(toWhatsappNumber('+593 99 652 5627'), '593996525627');
  assert.equal(toWhatsappNumber('593996525627'), '593996525627');
});

test('wa.me: entrada inválida → null', () => {
  assert.equal(toWhatsappNumber('0196525627'), null);
  assert.equal(toWhatsappNumber('12345'), null);
  assert.equal(toWhatsappNumber('+593'), null);
  assert.equal(toWhatsappNumber(''), null);
  assert.equal(toWhatsappNumber(undefined), null);
});

test('mensaje de error esperado', () => {
  assert.equal(PHONE_ERROR, 'Ingresa un celular de 10 dígitos (09XXXXXXXX).');
});

test('coincide con normalizePhone del servidor', () => {
  const samples = [
    '099 652 5627',
    '0996525627',
    '+593 99 652 5627',
    '593996525627',
    '+5939965256271',
    '0196525627',
    '12345',
    '',
  ];
  for (const s of samples) {
    assert.equal(toLocalPhone(s), normalizePhone(s), `muestra: ${JSON.stringify(s)}`);
  }
});
