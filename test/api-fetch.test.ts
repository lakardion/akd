import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { apiFetch } from '../src/trpc.ts';

const store = new Map<string, string>();
let reloads = 0;
let statuses: number[] = [];

Object.assign(globalThis, {
  sessionStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  },
  location: { reload: () => reloads++ },
  fetch: async () => new Response(null, { status: statuses.shift() }),
});

beforeEach(() => {
  store.clear();
  reloads = 0;
});

const run = async (...codes: number[]) => {
  statuses = [...codes];
  for (let i = 0; i < codes.length; i++) await apiFetch('/api/trpc/me');
};

test('two 401 answers reload once', async () => {
  await run(401, 401);
  assert.equal(reloads, 1);
});

test('a 503 between two 401 answers does not clear the flag', async () => {
  await run(401, 503, 401);
  assert.equal(reloads, 1);
});

test('a good answer clears the flag', async () => {
  await run(401, 200, 401);
  assert.equal(reloads, 2);
});

test('a refusal of the ledger does not reload', async () => {
  await run(400);
  assert.equal(reloads, 0);
});
