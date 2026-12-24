import { classSessionsRouter } from './class-sessions.ts';
import { paymentsRouter } from './payments.ts';
import { procedure, router } from './trpc.ts';

export const appRouter = router({
  me: procedure.query(({ ctx }) => ({
    email: ctx.email,
    logoutUrl: ctx.logoutUrl,
  })),
  classSessions: classSessionsRouter,
  payments: paymentsRouter,
});

export type AppRouter = typeof appRouter;
