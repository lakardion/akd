import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { accessEmail } from './access.ts';
import type { AccessEnv } from './access.ts';
import type { Database } from './db/schema.ts';
import { appRouter } from './router/index.ts';

type Env = AccessEnv & {
  DEV_USER_EMAIL?: string;
  HYPERDRIVE: { connectionString: string };
};

export default {
  async fetch(request: Request, env: Env) {
    /** The build folds `import.meta.env?.DEV` to false, so the bypass is gone from a deploy. */
    const email =
      (import.meta.env?.DEV && env.DEV_USER_EMAIL) ||
      (await accessEmail(request, env));
    if (!email)
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    if (
      request.method !== 'GET' &&
      request.headers.get('X-Requested-With') !== 'XMLHttpRequest'
    ) {
      return Response.json({ error: 'forbidden' }, { status: 403 });
    }
    /** A Worker cannot share a connection between requests. The pool connects at the first query. */
    const { connectionString } = env.HYPERDRIVE;
    const db = new Kysely<Database>({
      dialect: new PostgresDialect({
        pool: new Pool({ connectionString, max: 5 }),
      }),
    });
    try {
      return await fetchRequestHandler({
        endpoint: '/api/trpc',
        req: request,
        router: appRouter,
        createContext: () => ({
          email,
          logoutUrl: `${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/logout`,
          db,
        }),
        onError: ({ path, error }) => console.error('trpc', path, error),
      });
    } finally {
      await db.destroy();
    }
  },
};
