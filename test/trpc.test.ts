import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MutationObserver, QueryObserver } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { queryClient } from '../src/trpc.ts';

const refusal = new TRPCClientError('El alumno no existe.', {
  result: {
    error: { code: -32600, message: '', data: { code: 'BAD_REQUEST' } },
  },
});

test('a failed load is tried once more, and a refusal is not', () => {
  const retry = queryClient.getDefaultOptions().queries?.retry;
  assert.ok(typeof retry === 'function');
  assert.equal(retry(0, new Error()), true);
  assert.equal(retry(1, new Error()), false);
  assert.equal(retry(0, refusal), false);
});

test('a refused write refreshes the screen and does not wait for it', async () => {
  let loads = 0;
  let finish = () => {};
  const queryFn = () => {
    loads++;
    if (loads === 1) return 1;
    return new Promise<number>((resolve) => (finish = () => resolve(2)));
  };
  const unsubscribe = new QueryObserver(queryClient, {
    queryKey: ['list'],
    queryFn,
  }).subscribe(() => {});
  await queryClient.ensureQueryData({ queryKey: ['list'], queryFn });
  const write = new MutationObserver(queryClient, {
    mutationFn: () => Promise.reject(refusal),
  });
  /** The second load is still open here. */
  await assert.rejects(write.mutate(), refusal);
  assert.equal(loads, 2);
  finish();
  unsubscribe();
  queryClient.clear();
});
