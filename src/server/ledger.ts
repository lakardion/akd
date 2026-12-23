import { TRPCError } from '@trpc/server';
import { Decimal } from 'decimal.js';
import { sql } from 'kysely';
import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from './db/schema.ts';

/**
 * A decimal string above 0 with up to 2 places. Postgres rounds a third place
 * without an error and accepts `NaN`, so both stop here.
 */
const decimal = (integerDigits: number) =>
  z
    .string()
    .regex(new RegExp(`^(?=.*[1-9])\\d{1,${integerDigits}}(\\.\\d{1,2})?$`));

/** The size of the `numeric` column. */
const hours = decimal(6);

export const purchaseInput = z.union([
  z.strictObject({ hourRateId: z.uuid(), hours }),
  z.strictObject({ hourPackageId: z.uuid() }),
]);

export const paymentInput = z.strictObject({
  studentId: z.uuid(),
  date: z.date(),
  paymentMethod: z.enum(['CASH', 'TRANSFER']),
  purchase: purchaseInput,
});

type Db = Kysely<Database>;
type Trx = Transaction<Database>;

/** The form shows the message, so it is in Spanish. */
const refuse = (message: string) =>
  new TRPCError({ code: 'BAD_REQUEST', message });

/** One line of money: hours times rate, rounded half up to 2 places. */
const lineAmount = (lineHours: string, lineRate: string) =>
  new Decimal(lineHours).times(lineRate).toFixed(2, Decimal.ROUND_HALF_UP);

/**
 * Locks the students in id order, so that two writes cannot deadlock. The
 * accounts come from a second query, because it must see what the writes
 * before the lock have saved.
 */
async function lockStudents(trx: Trx, ids: string[]) {
  const idIn = (column: 'id' | 'student_id') =>
    sql<boolean>`${sql.ref(column)} = any(${ids}::uuid[])`;
  const students = await trx
    .selectFrom('student')
    .select('id')
    .where(idIn('id'))
    .orderBy('id')
    .forUpdate()
    .execute();
  if (students.length !== ids.length)
    throw refuse('Hay un alumno repetido o que no existe.');
  const accounts = await trx
    .selectFrom('student_account')
    .selectAll()
    .where(idIn('student_id'))
    .execute();
  const byId = new Map(accounts.map((row) => [row.student_id, row]));
  return students.map((student) => ({ ...student, ...byId.get(student.id)! }));
}

/** Computes the hours and the value of a purchase. The save uses it too. */
export async function quotePayment(
  db: Db,
  purchase: z.infer<typeof purchaseInput>,
) {
  if ('hourPackageId' in purchase) {
    const pack = await db
      .selectFrom('hour_package')
      .select(['pack_hours as hours', 'total_value as value'])
      .where('id', '=', purchase.hourPackageId)
      .executeTakeFirst();
    if (!pack) throw refuse('El paquete de horas no existe.');
    return pack;
  }
  const price = await db
    .selectFrom('hour_rate')
    .select('rate')
    .where('id', '=', purchase.hourRateId)
    .where('type', '=', 'STUDENT')
    .where('is_active', '=', true)
    .executeTakeFirst();
  if (!price) throw refuse('El precio por hora no existe.');
  return {
    hours: new Decimal(purchase.hours).toFixed(2),
    value: lineAmount(purchase.hours, price.rate),
  };
}

export async function createPayment(
  db: Db,
  input: z.infer<typeof paymentInput>,
) {
  return db.transaction().execute(async (trx) => {
    const [student] = await lockStudents(trx, [input.studentId]);
    if (new Decimal(student!.debt_hours).gt(0))
      throw refuse('El alumno tiene una deuda. Primero hay que pagarla.');
    return trx
      .insertInto('payment')
      .values({
        ...(await quotePayment(trx, input.purchase)),
        student_id: input.studentId,
        date: input.date,
        payment_method: input.paymentMethod,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  });
}
