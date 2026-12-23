import { Client } from 'pg';
import { accessEmail } from './access.ts';
import type { AccessEnv } from './access.ts';
import { insertPayment } from './write.ts';

type Env = AccessEnv & { HYPERDRIVE?: { connectionString: string } };

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/'))
      return json({ error: 'not found' }, 404);

    const email = await accessEmail(request, env);
    if (!email) return json({ error: 'unauthorized' }, 401);

    if (
      request.method === 'POST' &&
      request.headers.get('X-Requested-With') !== 'XMLHttpRequest'
    ) {
      return json({ error: 'forbidden' }, 403);
    }

    const route = `${request.method} ${url.pathname}`;
    if (route !== 'GET /api/me' && route !== 'POST /api/write') {
      return json({ error: 'not found' }, 404);
    }

    const client = new Client({
      connectionString: env.HYPERDRIVE?.connectionString,
    });
    try {
      await client.connect();
      if (route === 'POST /api/write') {
        const hours = await insertPayment(client, {
          fail: url.searchParams.get('fail') === '1',
        });
        return json({ hours });
      }
      const { rows } = await client.query<{ payments: string }>(
        'select count(*) as payments from trial.payment'
      );
      return json({ email, payments: Number(rows[0]?.payments) });
    } catch (error) {
      console.error('request failed', error);
      return json({ error: 'server error' }, 500);
    } finally {
      await client.end().catch(() => {});
    }
  },
};
