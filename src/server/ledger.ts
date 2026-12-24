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

/** The sizes of the `numeric` columns. */
const hours = decimal(6);
const rate = decimal(10);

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

export const classSessionInput = z.strictObject({
  date: z.date(),
  hours,
  teacherId: z.uuid(),
  teacherRateId: z.uuid(),
  /** `rate` is the price of the hours that the balance does not cover. */
  students: z.array(
    z.strictObject({ studentId: z.uuid(), rate: rate.optional() }),
  ),
});

export const classSessionId = z.strictObject({ id: z.uuid() });

type Db = Kysely<Database>;
type Trx = Transaction<Database>;
type ClassSessionInput = z.infer<typeof classSessionInput>;
type Shortfall = {
  studentId: string;
  name: string;
  lastName: string;
  hours: string;
};

/** The form shows the message, so it is in Spanish. */
export const refuse = (message: string) =>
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
    .select(['id', 'name', 'last_name', 'is_active'])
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
type LockedStudent = Awaited<ReturnType<typeof lockStudents>>[number];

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

/**
 * Makes a debt of the class hours that the balance does not cover.
 * `student.balance` is from before the class. Returns the uncovered hours when
 * they have no rate.
 */
async function charge(
  trx: Trx,
  classSessionId: string,
  student: LockedStudent,
  classHours: string,
  debtRate: string | undefined,
): Promise<Shortfall | undefined> {
  const short = new Decimal(classHours).minus(student.balance);
  if (short.lte(0)) return;
  if (!debtRate)
    return {
      studentId: student.id,
      name: student.name,
      lastName: student.last_name,
      hours: short.toFixed(2),
    };
  await trx
    .insertInto('student_debt')
    .values({
      class_session_id: classSessionId,
      student_id: student.id,
      hours: short.toFixed(2),
      rate: debtRate,
    })
    .execute();
}

/** Writes the class and returns the students who need a debt rate. */
async function writeNewClassSession(trx: Trx, input: ClassSessionInput) {
  const students = await lockStudents(
    trx,
    input.students.map((student) => student.studentId),
  );
  if (students.some((student) => !student.is_active))
    throw refuse('Hay un alumno inactivo.');
  const teacher = await trx
    .selectFrom('teacher')
    .select('id')
    .where('id', '=', input.teacherId)
    .where('is_active', '=', true)
    .executeTakeFirst();
  if (!teacher) throw refuse('El profesor no existe o está inactivo.');
  const teacherRate = await trx
    .selectFrom('hour_rate')
    .select('rate')
    .where('id', '=', input.teacherRateId)
    .where('type', '=', 'TEACHER')
    .where('is_active', '=', true)
    .executeTakeFirst();
  if (!teacherRate)
    throw refuse('El precio del profesor no existe o está inactivo.');

  const { id } = await trx
    .insertInto('class_session')
    .values({
      date: input.date,
      hours: input.hours,
      teacher_id: input.teacherId,
      teacher_rate_id: input.teacherRateId,
      teacher_rate: teacherRate.rate,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const rates = new Map(input.students.map((s) => [s.studentId, s.rate]));
  const withoutRate: Shortfall[] = [];
  for (const student of students) {
    await trx
      .insertInto('class_session_student')
      .values({ class_session_id: id, student_id: student.id })
      .execute();
    const short = await charge(
      trx,
      id,
      student,
      input.hours,
      rates.get(student.id),
    );
    if (short) withoutRate.push(short);
  }
  return { id, withoutRate };
}

export async function createClassSession(db: Db, input: ClassSessionInput) {
  return db.transaction().execute(async (trx) => {
    const { id, withoutRate } = await writeNewClassSession(trx, input);
    if (withoutRate.length)
      throw refuse(
        `Falta el precio de la deuda de: ${withoutRate.map((s) => `${s.name} ${s.lastName}`).join(', ')}.`,
      );
    return { id };
  });
}

/** Runs the save, rolls it back, and returns who needs a debt rate. */
export async function previewClassSession(db: Db, input: ClassSessionInput) {
  const trx = await db.startTransaction().execute();
  try {
    return (await writeNewClassSession(trx, input)).withoutRate;
  } finally {
    await trx.rollback().execute();
  }
}

/**
 * Locks the class and returns its student ids. The class lock comes before the
 * student locks in every write to a saved class, so two writes cannot deadlock.
 * The ids come from a second query, after the lock.
 */
async function lockClassSession(trx: Trx, id: string) {
  const row = await trx
    .selectFrom('class_session')
    .select('id')
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw refuse('La clase no existe.');
  const students = await trx
    .selectFrom('class_session_student')
    .select('student_id')
    .where('class_session_id', '=', id)
    .execute();
  return { ...row, studentIds: students.map((s) => s.student_id) };
}

/**
 * Deletes the class. The cascade removes its students and their debts, so the
 * hours go back to the students. The student locks stop a debt payment that
 * runs at the same time.
 */
export async function deleteClassSession(
  db: Db,
  { id }: z.infer<typeof classSessionId>,
) {
  return db.transaction().execute(async (trx) => {
    const session = await lockClassSession(trx, id);
    await lockStudents(trx, session.studentIds);
    await trx.deleteFrom('class_session').where('id', '=', id).execute();
  });
}
