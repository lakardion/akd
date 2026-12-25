import { sql, type Kysely } from 'kysely';
import { z } from 'zod';
import {
  classSessionId,
  classSessionInput,
  classSessionPreview,
  classSessionUpdate,
  deleteClassSession,
  previewClassSession,
  refuse,
  saveClassSession,
  unpaidClassSessions,
} from '../ledger.ts';
import type { Database } from '../db/schema.ts';
import {
  classDay,
  classEnd,
  classStudents,
  classStudentsWithDebt,
  cursor,
  isAfterToday,
  isGiven,
  readPage,
} from './queries.ts';
import { procedure, router } from './trpc.ts';

const filters = {
  teacherId: z.uuid().optional(),
  studentId: z.uuid().optional(),
  paid: z.boolean().optional(),
};

/** The ids of the classes that a student attends. */
const attendedBy = (db: Kysely<Database>, studentId: string) =>
  db
    .selectFrom('class_session_student')
    .select('class_session_id')
    .where('student_id', '=', studentId);

/**
 * The classes with their teacher and all their students, narrowed by each
 * filter that is set. The student filter picks the classes only.
 */
const classRows = (
  db: Kysely<Database>,
  { teacherId, studentId, paid }: z.infer<z.ZodObject<typeof filters>>,
) =>
  db
    .selectFrom('class_session')
    .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
    .select([
      'class_session.id',
      'class_session.date',
      'class_session.hours',
      'class_session.teacher_id as teacherId',
      'teacher.name as teacherName',
      'teacher.last_name as teacherLastName',
      sql<boolean>`class_session.teacher_payment_id is not null`.as('locked'),
      classStudentsWithDebt.as('students'),
    ])
    .$if(teacherId !== undefined, (qb) =>
      qb.where('class_session.teacher_id', '=', teacherId!),
    )
    .$if(studentId !== undefined, (qb) =>
      qb.where('class_session.id', 'in', attendedBy(db, studentId!)),
    )
    .$if(paid !== undefined, (qb) =>
      qb.where(
        'class_session.teacher_payment_id',
        paid ? 'is not' : 'is',
        null,
      ),
    );

export const classSessionsRouter = router({
  /** An infinite query adds `direction` to the input, so it is not strict. */
  all: procedure
    .input(z.object({ cursor }))
    .query(async ({ ctx, input: { cursor: page } }) => {
      const { rows, nextCursor } = await readPage(
        ctx.db
          .selectFrom('class_session')
          .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
          .select([
            'class_session.id',
            'class_session.date',
            'class_session.hours',
            'teacher.name as teacherName',
            'teacher.last_name as teacherLastName',
            'class_session.teacher_payment_id',
          ])
          .orderBy('class_session.date', 'desc')
          .orderBy('class_session.id', 'desc'),
        page,
      );
      return {
        classSessions: rows.map((row) => {
          const { teacher_payment_id, ...rest } = row;
          return { ...rest, locked: teacher_payment_id !== null };
        }),
        nextCursor,
      };
    }),
  single: procedure.input(classSessionId).query(async ({ ctx, input }) => {
    const session = await ctx.db
      .selectFrom('class_session')
      .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
      .innerJoin('hour_rate', 'hour_rate.id', 'class_session.teacher_rate_id')
      .select([
        'class_session.id',
        'class_session.date',
        'class_session.hours',
        'class_session.teacher_id as teacherId',
        'teacher.name as teacherName',
        'teacher.last_name as teacherLastName',
        'class_session.teacher_rate_id as teacherRateId',
        'hour_rate.description as teacherRateDescription',
        'class_session.teacher_rate as teacherRate',
        'class_session.teacher_payment_id',
      ])
      .where('class_session.id', '=', input.id)
      .executeTakeFirst();
    if (!session) throw refuse('La clase no existe.');
    const { teacher_payment_id, ...rest } = session;
    const students = await ctx.db
      .selectFrom('class_session_student')
      .innerJoin('student', 'student.id', 'class_session_student.student_id')
      .select(['student.id', 'student.name', 'student.last_name as lastName'])
      .where('class_session_student.class_session_id', '=', input.id)
      .orderBy('student.last_name')
      .orderBy('student.name')
      .orderBy('student.id')
      .execute();
    return { ...rest, locked: teacher_payment_id !== null, students };
  }),
  /** The classes that touch the time from `from` to `to`, by date. */
  range: procedure
    .input(z.strictObject({ from: z.date(), to: z.date(), ...filters }))
    .query(({ ctx, input: { from, to, ...rest } }) =>
      classRows(ctx.db, rest)
        .where('class_session.date', '<', to)
        .where(sql<boolean>`${classEnd} > ${from}`)
        .orderBy('class_session.date')
        .orderBy('class_session.id')
        .execute(),
    ),
  /**
   * With no `until`, it starts at the newest class. An infinite query adds
   * `direction` to the input, so it is not strict.
   */
  list: procedure
    .input(z.object({ cursor, until: z.date().optional(), ...filters }))
    .query(async ({ ctx, input: { cursor: page, until, ...rest } }) => {
      const { rows, nextCursor } = await readPage(
        classRows(ctx.db, rest)
          .$if(until !== undefined, (qb) =>
            qb.where('class_session.date', '<', until!),
          )
          .orderBy('class_session.date', 'desc')
          .orderBy('class_session.id', 'desc'),
        page,
      );
      return { classSessions: rows, nextCursor };
    }),
  detail: procedure.input(classSessionId).query(async ({ ctx, input }) => {
    const row = await classRows(ctx.db, {})
      .innerJoin('hour_rate', 'hour_rate.id', 'class_session.teacher_rate_id')
      .leftJoin(
        'teacher_payment',
        'teacher_payment.id',
        'class_session.teacher_payment_id',
      )
      .select([
        'class_session.teacher_rate_id as teacherRateId',
        'hour_rate.description as teacherRateDescription',
        'class_session.teacher_rate as teacherRate',
        'teacher_payment.date as paidOn',
      ])
      .where('class_session.id', '=', input.id)
      .executeTakeFirst();
    if (!row) throw refuse('La clase no existe.');
    return row;
  }),
  /** The first day after today with a class, as its first class and count. */
  nextDay: procedure.query(
    async ({ ctx }) =>
      (await ctx.db
        .selectFrom('class_session')
        .select([
          sql<Date>`min(class_session.date)`.as('firstClass'),
          sql<number>`count(*)::int`.as('classCount'),
        ])
        .where(isAfterToday)
        .groupBy(classDay)
        .orderBy(classDay)
        .limit(1)
        .executeTakeFirst()) ?? null,
  ),
  unpaid: procedure
    .input(z.strictObject({ teacherId: z.uuid() }))
    .query(({ ctx, input }) =>
      unpaidClassSessions(ctx.db, input.teacherId)
        .select([isGiven.as('isGiven'), classStudents.as('students')])
        .execute(),
    ),
  /** The next 5 classes that are not given, of a student or of a teacher. */
  next: procedure
    .input(
      z.union([
        z.strictObject({ studentId: z.uuid() }),
        z.strictObject({ teacherId: z.uuid() }),
      ]),
    )
    .query(({ ctx, input }) => {
      const select = ctx.db
        .selectFrom('class_session')
        .innerJoin('teacher', 'teacher.id', 'class_session.teacher_id')
        .select([
          'class_session.id',
          'class_session.date',
          'class_session.hours',
          'teacher.name as teacherName',
          'teacher.last_name as teacherLastName',
          classStudents.as('students'),
        ])
        .where(sql<boolean>`not ${isGiven}`)
        .orderBy('class_session.date')
        .orderBy('class_session.id')
        .limit(5);
      return (
        'studentId' in input
          ? select.where(
              'class_session.id',
              'in',
              attendedBy(ctx.db, input.studentId),
            )
          : select.where('class_session.teacher_id', '=', input.teacherId)
      ).execute();
    }),
  delete: procedure
    .input(classSessionId)
    .mutation(({ ctx, input }) => deleteClassSession(ctx.db, input)),
  preview: procedure
    .input(classSessionPreview)
    .query(({ ctx, input }) => previewClassSession(ctx.db, input)),
  create: procedure
    .input(classSessionInput)
    .mutation(({ ctx, input }) => saveClassSession(ctx.db, input)),
  update: procedure
    .input(classSessionUpdate)
    .mutation(({ ctx, input }) => saveClassSession(ctx.db, input)),
});
