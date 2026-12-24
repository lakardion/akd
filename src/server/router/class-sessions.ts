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
import { PAGE_SIZE } from './queries.ts';
import { procedure, router } from './trpc.ts';

export const classSessionsRouter = router({
  /** An infinite query adds `direction` to the input, so it is not strict. */
  all: procedure
    .input(z.object({ cursor: z.int().min(1).default(1) }))
    .query(async ({ ctx, input: { cursor } }) => {
      const rows = await ctx.db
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
        .orderBy('class_session.id', 'desc')
        .limit(PAGE_SIZE + 1)
        .offset((cursor - 1) * PAGE_SIZE)
        .execute();
      return {
        classSessions: rows.slice(0, PAGE_SIZE).map((row) => {
          const { teacher_payment_id, ...rest } = row;
          return { ...rest, locked: teacher_payment_id !== null };
        }),
        nextCursor: rows.length > PAGE_SIZE ? cursor + 1 : null,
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
  unpaid: procedure
    .input(z.strictObject({ teacherId: z.uuid() }))
    .query(({ ctx, input }) =>
      unpaidClassSessions(ctx.db, input.teacherId).execute(),
    ),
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
