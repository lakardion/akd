import { sql } from 'kysely';
import { z } from 'zod';
import { month } from '../../month.ts';
import { inMonth } from './queries.ts';
import { procedure, router } from './trpc.ts';

export const analyticsRouter = router({
  /**
   * Inactive students too, because their debt stays. A small debt can round to
   * an amount of 0, so the filter reads the hours.
   */
  debtors: procedure.query(({ ctx }) =>
    ctx.db
      .selectFrom('student')
      .innerJoin('student_account', 'student_id', 'student.id')
      .select([
        'student.id',
        'student.name',
        'student.last_name as lastName',
        'student_account.debt_amount as debtAmount',
      ])
      .where('student_account.debt_hours', '>', '0')
      .orderBy('student.last_name')
      .orderBy('student.name')
      .orderBy('student.id')
      .execute(),
  ),
  upcomingClasses: procedure.query(({ ctx }) =>
    ctx.db
      .selectFrom('class_session')
      .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
      .leftJoin(
        'class_session_student',
        'class_session_student.class_session_id',
        'class_session.id',
      )
      .select([
        'class_session.id',
        'class_session.date',
        'class_session.hours',
        'teacher.name as teacherName',
        'teacher.last_name as teacherLastName',
        sql<number>`count(class_session_student.student_id)::int`.as(
          'studentCount',
        ),
      ])
      .where('class_session.date', '>=', new Date())
      .groupBy(['class_session.id', 'teacher.id'])
      .orderBy('class_session.date')
      .orderBy('class_session.id')
      .execute(),
  ),
  revenue: procedure.input(z.strictObject({ month })).query(({ ctx, input }) =>
    ctx.db
      .selectFrom('payment')
      .select([
        sql<string>`coalesce(sum(value), 0.00)`.as('value'),
        sql<string>`coalesce(sum(hours), 0.00)`.as('hours'),
      ])
      .where(inMonth('payment.date', input.month))
      .executeTakeFirstOrThrow(),
  ),
});
