import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';

export type AccessEnv = { ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string };

let remoteKeys: JWTVerifyGetKey | undefined;

/** Returns the email of a valid Access token, else null. */
export async function accessEmail(
  request: Request,
  env: AccessEnv,
  keys?: JWTVerifyGetKey,
): Promise<string | null> {
  const issuer = env.ACCESS_TEAM_DOMAIN;
  const audience = env.ACCESS_AUD;
  /** jose skips the issuer or audience check when the option is undefined. */
  if (!issuer || !audience) {
    console.error('ACCESS_TEAM_DOMAIN or ACCESS_AUD is missing');
    return null;
  }
  try {
    const { payload } = await jwtVerify(
      request.headers.get('Cf-Access-Jwt-Assertion') ?? '',
      keys ??
        (remoteKeys ??= createRemoteJWKSet(
          new URL(`${issuer}/cdn-cgi/access/certs`),
        )),
      { issuer, audience, algorithms: ['RS256'] },
    );
    return typeof payload.email === 'string' ? payload.email : null;
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    console.error('access token refused', code ?? message);
    return null;
  }
}
