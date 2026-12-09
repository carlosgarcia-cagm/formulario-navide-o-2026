import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centsToInput, formatUsd, parseUsdToCents, saldoLabel } from '../public/money.js';

test('formatUsd: centavos a texto con coma', () => {
  assert.equal(formatUsd(1350), '$13,50');
  assert.equal(formatUsd(1250), '$12,50');
  assert.equal(formatUsd(5), '$0,05');
  assert.equal(formatUsd(0), '$0,00');
  assert.equal(formatUsd(-650), '-$6,50');
});

test('saldoLabel: debe, a favor y pagado', () => {
  assert.equal(saldoLabel(1350), 'Debe $13,50');
  assert.equal(saldoLabel(-650), 'A favor $6,50');
  assert.equal(saldoLabel(0), 'Pagado');
});

test('centsToInput: rellena el campo con coma', () => {
  assert.equal(centsToInput(1350), '13,50');
  assert.equal(centsToInput(0), '0,00');
});

test('parseUsdToCents: acepta coma o punto, con o sin decimales y con $', () => {
  assert.equal(parseUsdToCents('13,50'), 1350);
  assert.equal(parseUsdToCents('13.50'), 1350);
  assert.equal(parseUsdToCents('13.5'), 1350);
  assert.equal(parseUsdToCents('13'), 1300);
  assert.equal(parseUsdToCents(' $ 12,05 '), 1205);
  assert.equal(parseUsdToCents('0'), 0);
  assert.equal(parseUsdToCents('10000'), 1000000);
});

test('parseUsdToCents: rechaza montos no válidos', () => {
  for (const text of ['', 'abc', '13,500', '-5', '1.000,00', '10000,01', '100000', '13,5a', null, undefined]) {
    assert.equal(parseUsdToCents(text), null, `debe rechazar ${JSON.stringify(text)}`);
  }
});
