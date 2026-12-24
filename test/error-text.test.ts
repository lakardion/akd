import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRPCClientError } from '@trpc/client';
import { errorText } from '../src/trpc.ts';

test('only the text of a refusal is shown', () => {
  const failure = (code: string) =>
    new TRPCClientError('El alumno no existe.', {
      result: { error: { code: -32600, message: '', data: { code } } },
    });
  assert.equal(errorText(failure('BAD_REQUEST')), 'El alumno no existe.');
  assert.match(errorText(failure('INTERNAL_SERVER_ERROR')) ?? '', /salió mal/);
  assert.equal(errorText(null), undefined);
});
