import {
  createPayment,
  paymentInput,
  purchaseInput,
  quotePayment,
} from '../ledger.ts';
import { procedure, router } from './trpc.ts';

export const paymentsRouter = router({
  quote: procedure
    .input(purchaseInput)
    .query(({ ctx, input }) => quotePayment(ctx.db, input)),
  create: procedure
    .input(paymentInput)
    .mutation(({ ctx, input }) => createPayment(ctx.db, input)),
});
