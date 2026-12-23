import { initTRPC } from '@trpc/server';
import superjson from 'superjson';

export type Context = { email: string; logoutUrl: string };

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  /** tRPC sends stack traces unless this is false. */
  isDev: import.meta.env?.DEV ?? false,
});

export const router = t.router;
export const procedure = t.procedure;
