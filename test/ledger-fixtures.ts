import type { Kysely } from 'kysely';
import type { Database } from '../src/server/db/schema.ts';
import { appRouter } from '../src/server/router/index.ts';

const date = new Date('2026-12-01T12:00:00Z');

/** Short actions for the ledger tests. Payments go through the API. */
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
  const freeRateId = await addRate('STUDENT', '0');

  const pay = (
    studentId: string,
    purchase: Parameters<typeof api.payments.quote>[0],
  ) =>
    api.payments.create({ studentId, date, paymentMethod: 'CASH', purchase });

  return {
    api,
    addRate,
    /** Adds a student who has these hours. */
    async addStudent(hours?: string) {
      const { id } = await db
        .insertInto('student')
        .values({ name: 'Ana', last_name: 'Lopez' })
        .returning('id')
        .executeTakeFirstOrThrow();
      if (hours) await pay(id, { hourRateId: freeRateId, hours });
      return id;
    },
    pay,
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
