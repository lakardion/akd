import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asTyped, hours, price, product, rate, typed } from '../src/amounts.ts';

test('a typed amount can have a comma and spaces', () => {
  assert.equal(typed(price).parse(' 1500,5 '), '1500.5');
  assert.equal(typed(hours).parse('10'), '10');
});

test('only a price can be 0', () => {
  for (const zero of ['0', '0,00']) {
    assert.ok(typed(price).safeParse(zero).success);
    assert.ok(!typed(hours).safeParse(zero).success);
    assert.ok(!typed(rate).safeParse(zero).success);
  }
});

test('a typed amount shows a Spanish text when it is refused', () => {
  const text = (value: string) =>
    typed(hours).safeParse(value).error?.issues[0]?.message;
  assert.equal(text(' '), 'Requerido');
  assert.equal(text('0'), 'Tiene que ser mayor que 0');
  for (const value of ['1.005', '1.000,5', '-1', 'NaN', '1234567'])
    assert.equal(
      text(value),
      'Escribí un número válido, con hasta 2 decimales',
    );
});

test('an empty amount can have its own text', () => {
  const text = (missing?: string) =>
    typed(hours, missing).safeParse(' ').error?.issues[0]?.message;
  assert.equal(text('Escribí la duración.'), 'Escribí la duración.');
  assert.equal(text(), 'Requerido');
});

test('a stored amount shows as a person would type it', () => {
  assert.equal(asTyped('1.50'), '1,5');
  assert.equal(asTyped('21350.50'), '21350,5');
  assert.equal(asTyped('8.00'), '8');
});

test('a product rounds half up to 2 places, as the ledger does', () => {
  assert.equal(product('1.15', '100'), 115);
  assert.equal(product('0.05', '0.10'), 0.01);
  assert.equal(product('1.50', '7400', 3), 33300);
  assert.equal(product('1.5', '1000.55'), 1500.83);
});
