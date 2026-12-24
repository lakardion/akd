import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRPCClientError } from '@trpc/client';
import { studentStatus } from '../src/student-status.ts';
import { errorText } from '../src/trpc.ts';

test('the status is inactive, then debt, then no hours, then hours', () => {
  const status = (isActive: boolean, balance: string, debtHours: string) =>
    studentStatus({ isActive, balance, debtHours }).label;
  assert.match(status(false, '0', '10.00'), /desactivado/);
  assert.match(status(true, '0.00', '10.00'), /debe/);
  for (const zero of ['0', '0.00'])
    assert.match(status(true, zero, zero), /no tiene/);
  assert.match(status(true, '1.50', '0.00'), /sin usar/);
});

test('only the text of a refusal is shown', () => {
  const failure = (code: string) =>
    new TRPCClientError('El alumno no existe.', {
      result: { error: { code: -32600, message: '', data: { code } } },
    });
  assert.equal(errorText(failure('BAD_REQUEST')), 'El alumno no existe.');
  assert.match(errorText(failure('INTERNAL_SERVER_ERROR')) ?? '', /salió mal/);
  assert.equal(errorText(null), undefined);
});
