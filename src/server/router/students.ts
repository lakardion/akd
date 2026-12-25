import { sql, type Kysely, type Updateable } from 'kysely';
import { z } from 'zod';
import type { Database, StudentTable } from '../db/schema.ts';
import { month } from '../../month.ts';
import { lockStudents, refuse } from '../ledger.ts';
import {
  cursor,
  inMonth,
  isGiven,
  nameContains,
  plain,
  readPage,
  searchText,
} from './queries.ts';
import { procedure, router } from './trpc.ts';

/**
 * An empty text or null is stored as null. A field that is left out does not
 * change.
 */
const optionalText = z
  .string()
  .trim()
  .transform((text) => text || null)
  .nullish();
const studentInput = z.strictObject({
  name: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  university: optionalText,
  faculty: optionalText,
  course: optionalText,
});
const studentId = z.strictObject({ id: z.uuid() });

const toRow = ({ lastName, ...rest }: z.infer<typeof studentInput>) => ({
  ...rest,
  last_name: lastName,
});

async function updateStudent(
  db: Kysely<Database>,
  id: string,
  values: Updateable<StudentTable>,
) {
  const updated = await db
    .updateTable('student')
    .set(values)
    .where('id', '=', id)
    .returning('id')
    .executeTakeFirst();
  if (!updated) throw refuse('El alumno no existe.');
}

/**
 * What a debt costs, rounded. The query must have the table `student_debt`.
 */
const debtAmount = sql<string>`round(student_debt.hours * student_debt.rate, 2)`;

const withAccount = (db: Kysely<Database>) =>
  db
    .selectFrom('student')
    .innerJoin('student_account', 'student_id', 'student.id');

/**
 * One row for each student, with the account. The coming debt is the part of
 * the unpaid debt that is in classes that are not given.
 */
const studentRows = (db: Kysely<Database>) =>
  withAccount(db)
    .leftJoin(
      db
        .selectFrom('student_debt')
        .innerJoin(
          'class_session',
          'class_session.id',
          'student_debt.class_session_id',
        )
        .where('student_debt.payment_id', 'is', null)
        .groupBy('student_debt.student_id')
        .select([
          'student_debt.student_id',
          sql<number>`count(*)::int`.as('classes'),
          sql<Date>`min(class_session.date)`.as('since'),
          sql<string>`sum(student_debt.hours) filter (where not ${isGiven})`.as(
            'coming_hours',
          ),
          sql<string>`sum(${debtAmount}) filter (where not ${isGiven})`.as(
            'coming_amount',
          ),
        ])
        .as('debt'),
      'debt.student_id',
      'student.id',
    )
    .select([
      'student.id',
      'student.name',
      'student.last_name as lastName',
      'student.university',
      'student.faculty',
      'student.course',
      'student.is_active as isActive',
      'student_account.balance',
      'student_account.debt_hours as debtHours',
      'student_account.debt_amount as debtAmount',
      sql<string>`coalesce(debt.coming_hours, 0.00)`.as('comingDebtHours'),
      sql<string>`coalesce(debt.coming_amount, 0.00)`.as('comingDebtAmount'),
      sql<number>`coalesce(debt.classes, 0)`.as('debtClasses'),
      sql<Date | null>`debt.since`.as('debtSince'),
    ]);

export const studentsRouter = router({
  /** An infinite query adds `direction` to the input, so it is not strict. */
  allSearch: procedure
    .input(
      z.object({
        query: searchText,
        activeOnly: z.boolean().default(false),
        cursor,
      }),
    )
    .query(async ({ ctx, input: { query, activeOnly, cursor: page } }) => {
      let select = withAccount(ctx.db)
        .select([
          'student.id',
          'student.name',
          'student.last_name as lastName',
          'student.is_active as isActive',
          'student_account.balance',
          'student_account.debt_hours as debtHours',
          'student_account.debt_amount as debtAmount',
        ])
        .where(nameContains(query));
      if (activeOnly) select = select.where('student.is_active', '=', true);
      const { rows, nextCursor } = await readPage(
        select
          .orderBy('student.last_name')
          .orderBy('student.name')
          .orderBy('student.id'),
        page,
      );
      return { students: rows, nextCursor };
    }),
  list: procedure.query(({ ctx }) =>
    studentRows(ctx.db)
      .orderBy(plain(sql`student.last_name`))
      .orderBy(plain(sql`student.name`))
      .orderBy('student.id')
      .execute(),
  ),
  single: procedure.input(studentId).query(async ({ ctx, input }) => {
    const student = await studentRows(ctx.db)
      .where('student.id', '=', input.id)
      .executeTakeFirst();
    if (!student) throw refuse('El alumno no existe.');
    return student;
  }),
  /** The classes that the student owes, oldest first. */
  debts: procedure
    .input(z.strictObject({ studentId: z.uuid() }))
    .query(({ ctx, input }) =>
      ctx.db
        .selectFrom('student_debt')
        .innerJoin(
          'class_session',
          'class_session.id',
          'student_debt.class_session_id',
        )
        .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
        .select([
          'class_session.id',
          'class_session.date',
          'teacher.name as teacherName',
          'teacher.last_name as teacherLastName',
          'student_debt.hours',
          'student_debt.rate',
          debtAmount.as('amount'),
          isGiven.as('isGiven'),
        ])
        .where('student_debt.student_id', '=', input.studentId)
        .where('student_debt.payment_id', 'is', null)
        .orderBy('class_session.date')
        .orderBy('class_session.id')
        .execute(),
    ),
  history: procedure
    .input(z.strictObject({ studentId: z.uuid(), month }))
    .query(async ({ ctx, input }) => {
      const payments = await ctx.db
        .selectFrom('payment')
        .select([
          'id',
          'date',
          'hours',
          'value',
          'payment_method as paymentMethod',
          sql<boolean>`exists (
            select 1 from student_debt where student_debt.payment_id = payment.id
          )`.as('isDebtPayment'),
        ])
        .where('student_id', '=', input.studentId)
        .where(inMonth('payment.date', input.month))
        .orderBy('id')
        .execute();
      const classes = await ctx.db
        .selectFrom('class_session_student')
        .innerJoin(
          'class_session',
          'class_session.id',
          'class_session_student.class_session_id',
        )
        .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
        .leftJoin('student_debt', (join) =>
          join
            .onRef('student_debt.class_session_id', '=', 'class_session.id')
            .onRef(
              'student_debt.student_id',
              '=',
              'class_session_student.student_id',
            )
            .on('student_debt.payment_id', 'is', null),
        )
        .select([
          'class_session.id',
          'class_session.date',
          'class_session.hours',
          'class_session.teacher_id as teacherId',
          'teacher.name as teacherName',
          'teacher.last_name as teacherLastName',
          isGiven.as('isGiven'),
          sql<string>`coalesce(student_debt.hours, 0.00)`.as('debtHours'),
          sql<string>`coalesce(${debtAmount}, 0.00)`.as('debtAmount'),
        ])
        .where('class_session_student.student_id', '=', input.studentId)
        .where(inMonth('class_session.date', input.month))
        .orderBy('class_session.id')
        .execute();
      return [
        ...payments.map((row) => ({ type: 'payment' as const, ...row })),
        ...classes.map((row) => ({ type: 'class' as const, ...row })),
      ].sort((a, b) => b.date.getTime() - a.date.getTime());
    }),
  create: procedure
    .input(studentInput)
    .mutation(({ ctx, input }) =>
      ctx.db
        .insertInto('student')
        .values(toRow(input))
        .returning('id')
        .executeTakeFirstOrThrow(),
    ),
  edit: procedure
    .input(studentInput.extend({ id: z.uuid() }))
    .mutation(({ ctx, input: { id, ...rest } }) =>
      updateStudent(ctx.db, id, toRow(rest)),
    ),
  active: procedure
    .input(z.strictObject({ id: z.uuid(), isActive: z.boolean() }))
    .mutation(({ ctx, input: { id, isActive } }) =>
      updateStudent(ctx.db, id, { is_active: isActive }),
    ),
  /**
   * A student with a payment or a class becomes inactive. The lock comes first,
   * so that a payment or a class saved at the same time is seen.
   */
  delete: procedure.input(studentId).mutation(({ ctx, input: { id } }) =>
    ctx.db.transaction().execute(async (trx) => {
      await lockStudents(trx, [id]);
      const used = await trx
        .selectFrom('payment')
        .select('student_id')
        .where('student_id', '=', id)
        .unionAll(
          trx
            .selectFrom('class_session_student')
            .select('student_id')
            .where('student_id', '=', id),
        )
        .limit(1)
        .executeTakeFirst();
      if (used) await updateStudent(trx, id, { is_active: false });
      else await trx.deleteFrom('student').where('id', '=', id).execute();
    }),
  ),
});
