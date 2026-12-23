import {
  classSessionInput,
  createClassSession,
  previewClassSession,
} from '../ledger.ts';
import { procedure, router } from './trpc.ts';

export const classSessionsRouter = router({
  preview: procedure
    .input(classSessionInput)
    .query(({ ctx, input }) => previewClassSession(ctx.db, input)),
  create: procedure
    .input(classSessionInput)
    .mutation(({ ctx, input }) => createClassSession(ctx.db, input)),
});
