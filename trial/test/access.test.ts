import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignJWT, generateKeyPair } from 'jose';
import { accessEmail } from '../src/access.ts';
import worker from '../src/index.ts';

const ISSUER = 'https://team.example.com';
const AUD = 'aud-1';
const env = { ACCESS_TEAM_DOMAIN: ISSUER, ACCESS_AUD: AUD };

const { privateKey, publicKey } = await generateKeyPair('RS256');
const other = await generateKeyPair('RS256');
const keys = async () => publicKey;

const sign = (
  claims: { iss?: string; aud?: string; exp?: string } = {},
  key = privateKey
) =>
  new SignJWT({ email: 'student@example.com' })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(claims.iss ?? ISSUER)
    .setAudience(claims.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '5m')
    .sign(key);

const ask = (token: string | null, e: object = env) =>
  accessEmail(
    new Request('https://akd.example.com/api/me', {
      headers: token === null ? {} : { 'Cf-Access-Jwt-Assertion': token },
    }),
    e,
    keys
  );

test('valid token gives the email', async () => {
  assert.equal(await ask(await sign()), 'student@example.com');
});

test('no header gives null', async () => {
  assert.equal(await ask(null), null);
});

test('changed payload with the same signature gives null', async () => {
  const [header, , signature] = (await sign()).split('.');
  const payload = Buffer.from(
    JSON.stringify({
      email: 'admin@example.com',
      iss: ISSUER,
      aud: AUD,
      exp: Math.floor(Date.now() / 1000) + 300,
    })
  ).toString('base64url');
  assert.equal(await ask(`${header}.${payload}.${signature}`), null);
});

test('token signed by another key gives null', async () => {
  assert.equal(await ask(await sign({}, other.privateKey)), null);
});

test('other audience gives null', async () => {
  assert.equal(await ask(await sign({ aud: 'aud-2' })), null);
});

test('other issuer gives null', async () => {
  assert.equal(
    await ask(await sign({ iss: 'https://evil.example.com' })),
    null
  );
});

test('expired token gives null', async () => {
  assert.equal(await ask(await sign({ exp: '-1m' })), null);
});

test('missing ACCESS_AUD gives null for a token of another application', async () => {
  assert.equal(
    await ask(await sign({ aud: 'aud-2' }), { ACCESS_TEAM_DOMAIN: ISSUER }),
    null
  );
});

test('missing ACCESS_TEAM_DOMAIN gives null for a token of another issuer', async () => {
  assert.equal(
    await ask(await sign({ iss: 'https://evil.example.com' }), {
      ACCESS_AUD: AUD,
    }),
    null
  );
});

test('the API refuses a request with no token before it checks the header', async () => {
  const me = await worker.fetch(
    new Request('https://akd.example.com/api/me'),
    env
  );
  assert.equal(me.status, 401);
  const write = await worker.fetch(
    new Request('https://akd.example.com/api/write', { method: 'POST' }),
    env
  );
  assert.equal(write.status, 401);
});
