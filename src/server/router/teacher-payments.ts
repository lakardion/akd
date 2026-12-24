import {
  createTeacherPayment,
  paymentId,
  quoteTeacherPayment,
  teacherPaymentInput,
  teacherPaymentSelection,
  undoTeacherPayment,
} from '../ledger.ts';
import { procedure, router } from './trpc.ts';

export const teacherPaymentsRouter = router({
  quote: procedure
    .input(teacherPaymentSelection)
    .query(({ ctx, input }) => quoteTeacherPayment(ctx.db, input)),
  create: procedure
    .input(teacherPaymentInput)
    .mutation(({ ctx, input }) => createTeacherPayment(ctx.db, input)),
  undo: procedure
    .input(paymentId)
    .mutation(({ ctx, input }) => undoTeacherPayment(ctx.db, input)),
});
