import type { Kysely, Updateable } from 'kysely';
import { z } from 'zod';
import type { Database, StudentTable } from '../db/schema.ts';
import { lockStudents, refuse } from '../ledger.ts';
import { PAGE_SIZE, inMonth, month, nameContains } from './queries.ts';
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

const withAccount = (db: Kysely<Database>) =>
  db
    .selectFrom('student')
    .innerJoin('student_account', 'student_id', 'student.id');

export const studentsRouter = router({
  /** An infinite query adds `direction` to the input, so it is not strict. */
  allSearch: procedure
    .input(
      z.object({
        query: z.string().trim().default(''),
        activeOnly: z.boolean().default(false),
        cursor: z.int().min(1).default(1),
      }),
    )
    .query(async ({ ctx, input: { query, activeOnly, cursor } }) => {
      let select = withAccount(ctx.db)
        .select([
          'student.id',
          'student.name',
          'student.last_name as lastName',
          'student.is_active as isActive',
          'student_account.balance',
          'student_account.debt_amount as debtAmount',
        ])
        .where(nameContains(query));
      if (activeOnly) select = select.where('student.is_active', '=', true);
      const rows = await select
        .orderBy('student.last_name')
        .orderBy('student.name')
        .orderBy('student.id')
        .limit(PAGE_SIZE + 1)
        .offset((cursor - 1) * PAGE_SIZE)
        .execute();
      return {
        students: rows.slice(0, PAGE_SIZE),
        nextCursor: rows.length > PAGE_SIZE ? cursor + 1 : null,
      };
    }),
  single: procedure.input(studentId).query(async ({ ctx, input }) => {
    const student = await withAccount(ctx.db)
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
      ])
      .where('student.id', '=', input.id)
      .executeTakeFirst();
    if (!student) throw refuse('El alumno no existe.');
    return student;
  }),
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
        .select([
          'class_session.id',
          'class_session.date',
          'class_session.hours',
          'teacher.name as teacherName',
          'teacher.last_name as teacherLastName',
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
