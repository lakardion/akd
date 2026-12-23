import { z } from 'zod';
import { hours, rate, refuse } from '../ledger.ts';
import { procedure, router } from './trpc.ts';

const description = z.string().trim().min(1);
/** A student price or a package can be free. */
const price = rate.or(z.string().regex(/^0(\.0{1,2})?$/));
const id = z.uuid();
const byId = z.strictObject({ id });

const teacherRateInput = z.strictObject({
  type: z.literal('TEACHER'),
  description,
  rate,
});
const studentRateInput = z.strictObject({
  type: z.literal('STUDENT'),
  description,
  rate: price,
});
const rateInput = z.discriminatedUnion('type', [
  teacherRateInput,
  studentRateInput,
]);
const rateEdit = z.discriminatedUnion('type', [
  teacherRateInput.extend({ id }),
  studentRateInput.extend({ id }),
]);
const packageInput = z.strictObject({
  description,
  packHours: hours,
  totalValue: price,
});

const noRate = () => refuse('El precio por hora no existe.');
const noPackage = () => refuse('El paquete de horas no existe.');

const toRow = (input: z.infer<typeof packageInput>) => ({
  description: input.description,
  pack_hours: input.packHours,
  total_value: input.totalValue,
});

const packageColumns = [
  'id',
  'description',
  'pack_hours as packHours',
  'total_value as totalValue',
] as const;

export const ratesRouter = router({
  hourRate: procedure.input(byId).query(async ({ ctx, input }) => {
    const row = await ctx.db
      .selectFrom('hour_rate')
      .select(['id', 'type', 'description', 'rate', 'is_active as isActive'])
      .where('id', '=', input.id)
      .executeTakeFirst();
    if (!row) throw noRate();
    return row;
  }),
  hourRates: procedure
    .input(z.strictObject({ type: z.enum(['TEACHER', 'STUDENT']) }))
    .query(({ ctx, input }) =>
      ctx.db
        .selectFrom('hour_rate')
        .select(['id', 'description', 'rate'])
        .where('type', '=', input.type)
        .where('is_active', '=', true)
        .orderBy('description')
        .orderBy('id')
        .execute(),
    ),
  createHourRate: procedure
    .input(rateInput)
    .mutation(({ ctx, input }) =>
      ctx.db
        .insertInto('hour_rate')
        .values(input)
        .returning('id')
        .executeTakeFirstOrThrow(),
    ),
  editHourRate: procedure
    .input(rateEdit)
    .mutation(async ({ ctx, input: { id, type, description, rate } }) => {
      const updated = await ctx.db
        .updateTable('hour_rate')
        .set({ description, rate })
        .where('id', '=', id)
        .where('type', '=', type)
        .returning('id')
        .executeTakeFirst();
      if (!updated) throw noRate();
    }),
  /**
   * A rate that a class uses becomes inactive. The lock comes first, so that a
   * class saved at the same time is seen.
   */
  deleteHourRate: procedure.input(byId).mutation(({ ctx, input }) =>
    ctx.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('hour_rate')
        .select('id')
        .where('id', '=', input.id)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw noRate();
      const used = await trx
        .selectFrom('class_session')
        .select('id')
        .where('teacher_rate_id', '=', input.id)
        .limit(1)
        .executeTakeFirst();
      if (used)
        await trx
          .updateTable('hour_rate')
          .set({ is_active: false })
          .where('id', '=', input.id)
          .execute();
      else
        await trx.deleteFrom('hour_rate').where('id', '=', input.id).execute();
    }),
  ),
  hourPackage: procedure.input(byId).query(async ({ ctx, input }) => {
    const row = await ctx.db
      .selectFrom('hour_package')
      .select(packageColumns)
      .where('id', '=', input.id)
      .executeTakeFirst();
    if (!row) throw noPackage();
    return row;
  }),
  hourPackages: procedure.query(({ ctx }) =>
    ctx.db
      .selectFrom('hour_package')
      .select(packageColumns)
      .orderBy('description')
      .orderBy('id')
      .execute(),
  ),
  createHourPackage: procedure
    .input(packageInput)
    .mutation(({ ctx, input }) =>
      ctx.db
        .insertInto('hour_package')
        .values(toRow(input))
        .returning('id')
        .executeTakeFirstOrThrow(),
    ),
  editHourPackage: procedure
    .input(packageInput.extend({ id }))
    .mutation(async ({ ctx, input }) => {
      const updated = await ctx.db
        .updateTable('hour_package')
        .set(toRow(input))
        .where('id', '=', input.id)
        .returning('id')
        .executeTakeFirst();
      if (!updated) throw noPackage();
    }),
  deleteHourPackage: procedure.input(byId).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .deleteFrom('hour_package')
      .where('id', '=', input.id)
      .returning('id')
      .executeTakeFirst();
    if (!deleted) throw noPackage();
  }),
});
