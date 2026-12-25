import type { Kysely } from 'kysely';
import type { Database } from '../src/server/db/schema.ts';
import { appRouter } from '../src/server/router/index.ts';

const date = new Date('2026-12-01T12:00:00Z');

const hour = 3_600_000;
/** The instant this many hours from now. */
export const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * hour);

/** Short actions for the ledger tests. Ledger writes go through the API. */
export async function ledger(db: Kysely<Database>) {
  const api = appRouter.createCaller({ db, email: '', logoutUrl: '' });
  const addRate = async (type: 'TEACHER' | 'STUDENT', rate: string) =>
    (
      await db
        .insertInto('hour_rate')
        .values({ type, description: 'rate', rate })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  const teacher = await db
    .insertInto('teacher')
    .values({ name: 'Bo', last_name: 'Diaz' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const facts = {
    date,
    teacherId: teacher.id,
    teacherRateId: await addRate('TEACHER', '500'),
  };
  const freeRateId = await addRate('STUDENT', '0');

  const pay = (
    studentId: string,
    purchase: Parameters<typeof api.payments.quote>[0],
  ) =>
    api.payments.create({ studentId, date, paymentMethod: 'CASH', purchase });

  const payDebt = (studentId: string) =>
    api.payments.payDebtTotal({ studentId, date, paymentMethod: 'CASH' });

  return {
    api,
    facts,
    addRate,
    /** Adds a student who has these hours. */
    async addStudent(hours?: string, name = 'Ana', lastName = 'Lopez') {
      const { id } = await db
        .insertInto('student')
        .values({ name, last_name: lastName })
        .returning('id')
        .executeTakeFirstOrThrow();
      if (hours) await pay(id, { hourRateId: freeRateId, hours });
      return id;
    },
    pay,
    payDebt,
    /** Creates a class of the teacher. Each student has the same rate. */
    async teach(
      teacherId: string,
      date: Date,
      hours: string,
      students: string[],
      rate = '100',
      teacherRateId = facts.teacherRateId,
    ) {
      const { id } = await api.classSessions.create({
        ...facts,
        teacherId,
        teacherRateId,
        date,
        hours,
        students: students.map((studentId) => ({ studentId, rate })),
      });
      return id;
    },
    attend: (studentId: string, hours: string, rate?: string) =>
      api.classSessions.create({
        ...facts,
        hours,
        students: [{ studentId, rate }],
      }),
    edit: (
      id: string,
      hours: string,
      students: { studentId: string; rate?: string }[],
    ) => api.classSessions.update({ ...facts, id, hours, students }),
    /** Balance, unpaid debt hours and amount owed. */
    async account(studentId: string) {
      const row = await db
        .selectFrom('student_account')
        .selectAll()
        .where('student_id', '=', studentId)
        .executeTakeFirstOrThrow();
      return [row.balance, row.debt_hours, row.debt_amount].map(Number);
    },
  };
}
