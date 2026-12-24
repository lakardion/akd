import { classSessionsRouter } from './class-sessions.ts';
import { paymentsRouter } from './payments.ts';
import { studentsRouter } from './students.ts';
import { teacherPaymentsRouter } from './teacher-payments.ts';
import { procedure, router } from './trpc.ts';

export const appRouter = router({
  me: procedure.query(({ ctx }) => ({
    email: ctx.email,
    logoutUrl: ctx.logoutUrl,
  })),
  classSessions: classSessionsRouter,
  payments: paymentsRouter,
  students: studentsRouter,
  teacherPayments: teacherPaymentsRouter,
});

export type AppRouter = typeof appRouter;
