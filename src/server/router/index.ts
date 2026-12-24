import { analyticsRouter } from './analytics.ts';
import { classSessionsRouter } from './class-sessions.ts';
import { paymentsRouter } from './payments.ts';
import { ratesRouter } from './rates.ts';
import { studentsRouter } from './students.ts';
import { teacherPaymentsRouter } from './teacher-payments.ts';
import { teachersRouter } from './teachers.ts';
import { procedure, router } from './trpc.ts';

export const appRouter = router({
  me: procedure.query(({ ctx }) => ({
    email: ctx.email,
    logoutUrl: ctx.logoutUrl,
  })),
  analytics: analyticsRouter,
  classSessions: classSessionsRouter,
  payments: paymentsRouter,
  rates: ratesRouter,
  students: studentsRouter,
  teacherPayments: teacherPaymentsRouter,
  teachers: teachersRouter,
});

export type AppRouter = typeof appRouter;
