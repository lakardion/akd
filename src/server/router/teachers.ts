import { Decimal } from 'decimal.js';
import { sql, type Kysely, type RawBuilder, type Updateable } from 'kysely';
import { z } from 'zod';
import type { Database, TeacherTable } from '../db/schema.ts';
import { allUnpaidClassSessions, classTotal, refuse } from '../ledger.ts';
import {
  PAGE_SIZE,
  classStudents,
  cursor,
  inMonth,
  isBeforeThisMonth,
  isGiven,
  month,
  nameContains,
  plain,
  readPage,
  searchText,
} from './queries.ts';
import { procedure, router } from './trpc.ts';

const teacherInput = z.strictObject({
  name: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
});
const teacherId = z.strictObject({ id: z.uuid() });

const toRow = ({ lastName, name }: z.infer<typeof teacherInput>) => ({
  name,
  last_name: lastName,
});

async function updateTeacher(
  db: Kysely<Database>,
  id: string,
  values: Updateable<TeacherTable>,
) {
  const updated = await db
    .updateTable('teacher')
    .set(values)
    .where('id', '=', id)
    .returning('id')
    .executeTakeFirst();
  if (!updated) throw refuse('El profesor no existe.');
}

const teachersByName = (db: Kysely<Database>, query: string) =>
  db
    .selectFrom('teacher')
    .where(nameContains(query))
    .orderBy('last_name')
    .orderBy('name')
    .orderBy('id');

const given = sql`owed.is_given`;
const due = sql`owed.is_given and owed.is_before_this_month`;
const coming = sql`not owed.is_given`;
const amountWhere = (condition: RawBuilder<unknown>) =>
  sql<string>`coalesce(sum(owed.total) filter (where ${condition}), 0.00)`;
const classesWhere = (condition: RawBuilder<unknown>) =>
  sql<number>`(count(owed.id) filter (where ${condition}))::int`;

/**
 * One row for each teacher. Given plus coming is all that is owed. Due is the
 * part of given from before this month.
 */
const teacherRows = (db: Kysely<Database>) =>
  db
    .selectFrom('teacher')
    .leftJoin(
      allUnpaidClassSessions(db)
        .select([
          'class_session.teacher_id',
          isGiven.as('is_given'),
          isBeforeThisMonth.as('is_before_this_month'),
        ])
        .as('owed'),
      'owed.teacher_id',
      'teacher.id',
    )
    .groupBy('teacher.id')
    .select([
      'teacher.id',
      'teacher.name',
      'teacher.last_name as lastName',
      'teacher.is_active as isActive',
      amountWhere(given).as('givenAmount'),
      classesWhere(given).as('givenClasses'),
      amountWhere(due).as('dueAmount'),
      classesWhere(due).as('dueClasses'),
      amountWhere(coming).as('comingAmount'),
      classesWhere(coming).as('comingClasses'),
      sql<Date | null>`min(owed.date)`.as('unpaidSince'),
    ]);

export const teachersRouter = router({
  /** An infinite query adds `direction` to the input, so it is not strict. */
  allSearch: procedure
    .input(z.object({ query: searchText, cursor }))
    .query(async ({ ctx, input: { query, cursor: page } }) => {
      const { rows, nextCursor } = await readPage(
        teachersByName(ctx.db, query).select([
          'id',
          'name',
          'last_name as lastName',
          'is_active as isActive',
        ]),
        page,
      );
      return { teachers: rows, nextCursor };
    }),
  search: procedure
    .input(z.strictObject({ query: searchText }))
    .query(({ ctx, input }) =>
      teachersByName(ctx.db, input.query)
        .select(['id', 'name', 'last_name as lastName'])
        .where('is_active', '=', true)
        .limit(PAGE_SIZE)
        .execute(),
    ),
  count: procedure.query(async ({ ctx }) => {
    const { count } = await ctx.db
      .selectFrom('teacher')
      .select(sql<number>`count(*)::int`.as('count'))
      .where('is_active', '=', true)
      .executeTakeFirstOrThrow();
    return count;
  }),
  list: procedure.query(({ ctx }) =>
    teacherRows(ctx.db)
      .orderBy(plain(sql`teacher.last_name`))
      .orderBy(plain(sql`teacher.name`))
      .orderBy('teacher.id')
      .execute(),
  ),
  single: procedure.input(teacherId).query(async ({ ctx, input }) => {
    const teacher = await teacherRows(ctx.db)
      .where('teacher.id', '=', input.id)
      .executeTakeFirst();
    if (!teacher) throw refuse('El profesor no existe.');
    const amountOwed = Decimal.add(
      teacher.givenAmount,
      teacher.comingAmount,
    ).toFixed(2);
    return { ...teacher, amountOwed };
  }),
  history: procedure
    .input(z.strictObject({ teacherId: z.uuid(), month }))
    .query(async ({ ctx, input }) => {
      const payments = await ctx.db
        .selectFrom('teacher_payment')
        .select([
          'id',
          'date',
          'value',
          'payment_method as paymentMethod',
          sql<number>`(
            select count(*)::int from class_session
            where class_session.teacher_payment_id = teacher_payment.id
          )`.as('classCount'),
        ])
        .where('teacher_id', '=', input.teacherId)
        .where(inMonth('teacher_payment.date', input.month))
        .orderBy('id')
        .execute();
      const classes = await ctx.db
        .selectFrom('class_session')
        .leftJoin(
          'class_session_student',
          'class_session_student.class_session_id',
          'class_session.id',
        )
        .select([
          'class_session.id',
          'class_session.date',
          'class_session.hours',
          classTotal(sql`count(class_session_student.student_id)`).as('total'),
          isGiven.as('isGiven'),
          sql<boolean>`class_session.teacher_payment_id is not null`.as(
            'isPaid',
          ),
          classStudents.as('students'),
        ])
        .where('teacher_id', '=', input.teacherId)
        .where(inMonth('class_session.date', input.month))
        .groupBy('class_session.id')
        .orderBy('class_session.id')
        .execute();
      return [
        ...payments.map((row) => ({ type: 'payment' as const, ...row })),
        ...classes.map((row) => ({ type: 'class' as const, ...row })),
      ].sort((a, b) => b.date.getTime() - a.date.getTime());
    }),
  create: procedure
    .input(teacherInput)
    .mutation(({ ctx, input }) =>
      ctx.db
        .insertInto('teacher')
        .values(toRow(input))
        .returning('id')
        .executeTakeFirstOrThrow(),
    ),
  edit: procedure
    .input(teacherInput.extend({ id: z.uuid() }))
    .mutation(({ ctx, input: { id, ...rest } }) =>
      updateTeacher(ctx.db, id, toRow(rest)),
    ),
  active: procedure
    .input(z.strictObject({ id: z.uuid(), isActive: z.boolean() }))
    .mutation(({ ctx, input: { id, isActive } }) =>
      updateTeacher(ctx.db, id, { is_active: isActive }),
    ),
  /**
   * A teacher with a class or a payment becomes inactive. The lock comes first,
   * so that a class or a payment saved at the same time is seen.
   */
  delete: procedure.input(teacherId).mutation(({ ctx, input: { id } }) =>
    ctx.db.transaction().execute(async (trx) => {
      const teacher = await trx
        .selectFrom('teacher')
        .select('id')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!teacher) throw refuse('El profesor no existe.');
      const used = await trx
        .selectFrom('class_session')
        .select('teacher_id')
        .where('teacher_id', '=', id)
        .unionAll(
          trx
            .selectFrom('teacher_payment')
            .select('teacher_id')
            .where('teacher_id', '=', id),
        )
        .limit(1)
        .executeTakeFirst();
      if (used) await updateTeacher(trx, id, { is_active: false });
      else await trx.deleteFrom('teacher').where('id', '=', id).execute();
    }),
  ),
});
