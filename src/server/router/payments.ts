import {
  createPayment,
  debtPaymentInput,
  payDebtTotal,
  paymentId,
  paymentInput,
  purchaseInput,
  quotePayment,
  undoPayment,
} from '../ledger.ts';
import { procedure, router } from './trpc.ts';

export const paymentsRouter = router({
  quote: procedure
    .input(purchaseInput)
    .query(({ ctx, input }) => quotePayment(ctx.db, input)),
  create: procedure
    .input(paymentInput)
    .mutation(({ ctx, input }) => createPayment(ctx.db, input)),
  payDebtTotal: procedure
    .input(debtPaymentInput)
    .mutation(({ ctx, input }) => payDebtTotal(ctx.db, input)),
  undo: procedure
    .input(paymentId)
    .mutation(({ ctx, input }) => undoPayment(ctx.db, input)),
});
