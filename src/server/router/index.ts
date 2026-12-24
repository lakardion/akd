import { procedure, router } from './trpc.ts';

export const appRouter = router({
  me: procedure.query(({ ctx }) => ({
    email: ctx.email,
    logoutUrl: ctx.logoutUrl,
  })),
});

export type AppRouter = typeof appRouter;
