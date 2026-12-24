import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import worker from '../src/server/index.ts';

const ISSUER = 'https://team.example.com';
const AUD = 'aud-1';
const env = {
  ACCESS_TEAM_DOMAIN: ISSUER,
  ACCESS_AUD: AUD,
  /** Nothing listens here: `me` must not open a connection. */
  HYPERDRIVE: { connectionString: 'postgres://u:p@127.0.0.1:1/none' },
};

const { privateKey, publicKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k1' };

/** The entry takes no keys argument, so the key set comes from a stubbed fetch. */
globalThis.fetch = async () => Response.json({ keys: [jwk] });

const token = await new SignJWT({ email: 'student@example.com' })
  .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
  .setIssuer(ISSUER)
  .setAudience(AUD)
  .setExpirationTime('5m')
  .sign(privateKey);

const call = (path: string, method = 'GET', signed = true) =>
  worker.fetch(
    new Request(`https://akd.example.com${path}`, {
      method,
      headers: signed ? { 'Cf-Access-Jwt-Assertion': token } : {},
    }),
    env,
  );

test('no token gives 401 before the header check', async () => {
  assert.equal((await call('/api/trpc/me', 'GET', false)).status, 401);
  assert.equal((await call('/api/trpc/me', 'POST', false)).status, 401);
});

test('valid token gives the email', async () => {
  const response = await call('/api/trpc/me');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.result.data.json.email, 'student@example.com');
});

test('POST without the header gives 403', async () => {
  assert.equal((await call('/api/trpc/me', 'POST')).status, 403);
});

test('unknown procedure gives 404 with no stack', async () => {
  const response = await call('/api/trpc/nope');
  assert.equal(response.status, 404);
  assert.ok(!(await response.text()).includes('"stack"'));
});
