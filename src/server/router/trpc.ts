import { initTRPC } from '@trpc/server';
import type { Kysely } from 'kysely';
import superjson from 'superjson';
import type { Database } from '../db/schema.ts';

export type Context = {
  email: string;
  logoutUrl: string;
  db: Kysely<Database>;
};

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  /** tRPC sends stack traces unless this is false. */
  isDev: import.meta.env?.DEV ?? false,
});

export const router = t.router;
export const procedure = t.procedure;
