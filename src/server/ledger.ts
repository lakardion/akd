import { TRPCError } from '@trpc/server';
import { Decimal } from 'decimal.js';
import { sql } from 'kysely';
import type { Kysely, RawBuilder, Transaction } from 'kysely';
import { z } from 'zod';
import { hours, rate } from '../amounts.ts';
import { fullName } from '../format.ts';
import type { Database } from './db/schema.ts';

const paymentMethod = z.enum(['CASH', 'TRANSFER']);

export const purchaseInput = z.union([
  z.strictObject({ hourRateId: z.uuid(), hours }),
  z.strictObject({ hourPackageId: z.uuid() }),
]);

export const paymentInput = z.strictObject({
  studentId: z.uuid(),
  date: z.date(),
  paymentMethod,
  purchase: purchaseInput,
});
export const debtPaymentInput = paymentInput.omit({ purchase: true });
export const paymentId = z.strictObject({ id: z.uuid() });

/** Postgres returns lowercase, and the edit compares ids. */
const uuid = z.uuid().toLowerCase();

export const classSessionInput = z.strictObject({
  date: z.date(),
  hours,
  teacherId: uuid,
  teacherRateId: uuid,
  /** `rate` is the price of the hours that the balance does not cover. */
  students: z.array(z.strictObject({ studentId: uuid, rate: rate.optional() })),
});

export const classSessionUpdate = classSessionInput.extend({ id: uuid });
export const classSessionPreview = classSessionInput.extend({
  id: uuid.optional(),
});

export const classSessionId = z.strictObject({ id: z.uuid() });

export const teacherPaymentSelection = z.strictObject({
  teacherId: z.uuid(),
  classSessionIds: z.array(z.uuid()).min(1),
});
export const teacherPaymentInput = teacherPaymentSelection.extend({
  date: z.date(),
  paymentMethod,
});

type Db = Kysely<Database>;
type Trx = Transaction<Database>;
type ClassSessionInput = z.infer<typeof classSessionPreview>;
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
export async function lockStudents(trx: Trx, ids: string[]) {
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

/** Pays all the unpaid debts of the student with one payment. */
export async function payDebtTotal(
  db: Db,
  input: z.infer<typeof debtPaymentInput>,
) {
  return db.transaction().execute(async (trx) => {
    const [student] = await lockStudents(trx, [input.studentId]);
    if (new Decimal(student!.debt_hours).lte(0))
      throw refuse('El alumno no tiene deudas.');
    const payment = await trx
      .insertInto('payment')
      .values({
        student_id: input.studentId,
        hours: student!.debt_hours,
        value: student!.debt_amount,
        date: input.date,
        payment_method: input.paymentMethod,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .updateTable('student_debt')
      .set({ payment_id: payment.id })
      .where('student_id', '=', input.studentId)
      .where('payment_id', 'is', null)
      .execute();
    return payment;
  });
}

/**
 * Deletes the payment. Its debts become unpaid again, and each one merges with
 * the unpaid debt that its class already has, at the rate of the older one.
 * The merge comes first, because a class allows one unpaid debt per student.
 */
export async function undoPayment(db: Db, { id }: z.infer<typeof paymentId>) {
  return db.transaction().execute(async (trx) => {
    const payment = await trx
      .selectFrom('payment')
      .select('student_id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!payment) throw refuse('El pago no existe.');
    const studentId = payment.student_id;
    await lockStudents(trx, [studentId]);

    const debts = await trx
      .selectFrom('student_debt')
      .select(['id', 'class_session_id', 'hours'])
      .where('student_id', '=', studentId)
      .where((eb) =>
        eb.or([eb('payment_id', '=', id), eb('payment_id', 'is', null)]),
      )
      .orderBy('created_at')
      .execute();
    const keptByClass = new Map<string, string>();
    for (const debt of debts) {
      const keptId = keptByClass.get(debt.class_session_id);
      if (!keptId) {
        keptByClass.set(debt.class_session_id, debt.id);
        continue;
      }
      await trx.deleteFrom('student_debt').where('id', '=', debt.id).execute();
      await trx
        .updateTable('student_debt')
        .set((eb) => ({ hours: eb('hours', '+', debt.hours) }))
        .where('id', '=', keptId)
        .execute();
    }
    await trx
      .updateTable('student_debt')
      .set({ payment_id: null })
      .where('payment_id', '=', id)
      .execute();
    const deleted = await trx
      .deleteFrom('payment')
      .where('id', '=', id)
      .returning('id')
      .executeTakeFirst();
    /** Another undo can delete it while this one waits for the lock. */
    if (!deleted) throw refuse('El pago no existe.');

    const { balance } = await trx
      .selectFrom('student_account')
      .select('balance')
      .where('student_id', '=', studentId)
      .executeTakeFirstOrThrow();
    if (new Decimal(balance).lt(0))
      throw refuse('El alumno ya usó horas de este pago.');
  });
}

/**
 * Takes the hours from the balance. The rest grows the unpaid debt of the
 * class or becomes a new one. `student.balance` is from before the write.
 * Returns the uncovered hours when they have no rate.
 */
async function charge(
  trx: Trx,
  classSessionId: string,
  student: LockedStudent,
  chargedHours: string,
  debtRate: string | undefined,
): Promise<Shortfall | undefined> {
  const short = new Decimal(chargedHours).minus(student.balance);
  if (short.lte(0)) return;
  const grown = await trx
    .updateTable('student_debt')
    .set((eb) => ({ hours: eb('hours', '+', short.toFixed(2)) }))
    .where('class_session_id', '=', classSessionId)
    .where('student_id', '=', student.id)
    .where('payment_id', 'is', null)
    .returning('id')
    .executeTakeFirst();
  if (grown) return;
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
      /**
       * `now()` is from before the lock wait. The order of the debts decides
       * the rate of a merge and what `release` cuts first.
       */
      created_at: sql<Date>`clock_timestamp()`,
    })
    .execute();
}

/**
 * Gives hours back by cutting the debts of the class and student: the unpaid
 * debt first, then the newest. Hours that no debt holds stay in the balance.
 */
async function release(
  trx: Trx,
  classSessionId: string,
  studentId: string,
  returnedHours: string,
) {
  const debts = await trx
    .selectFrom('student_debt')
    .select(['id', 'hours'])
    .where('class_session_id', '=', classSessionId)
    .where('student_id', '=', studentId)
    .orderBy(sql`payment_id is not null`)
    .orderBy('created_at', 'desc')
    .execute();
  let left = new Decimal(returnedHours);
  for (const debt of debts) {
    if (left.lte(0)) return;
    const cut = Decimal.min(left, debt.hours);
    if (cut.eq(debt.hours))
      await trx.deleteFrom('student_debt').where('id', '=', debt.id).execute();
    else
      await trx
        .updateTable('student_debt')
        .set({ hours: new Decimal(debt.hours).minus(cut).toFixed(2) })
        .where('id', '=', debt.id)
        .execute();
    left = left.minus(cut);
  }
}

/**
 * Writes a new class, or the edit of a saved one, and returns the students who
 * need a debt rate. A saved class keeps its inactive people and its rates, and
 * only the difference in hours moves.
 */
async function writeClassSession(
  trx: Trx,
  { id, students, ...facts }: ClassSessionInput,
) {
  const old = id === undefined ? undefined : await lockClassSession(trx, id);
  const rates = new Map(students.map((s) => [s.studentId, s.rate]));
  const oldIds = new Set(old?.studentIds);
  const locked = await lockStudents(trx, [
    ...students.map((s) => s.studentId),
    ...[...oldIds].filter((studentId) => !rates.has(studentId)),
  ]);
  if (locked.some((s) => !s.is_active && !oldIds.has(s.id)))
    throw refuse('Hay un alumno inactivo.');
  if (facts.teacherId !== old?.teacher_id) {
    const teacher = await trx
      .selectFrom('teacher')
      .select('id')
      .where('id', '=', facts.teacherId)
      .where('is_active', '=', true)
      .executeTakeFirst();
    if (!teacher) throw refuse('El profesor no existe o está inactivo.');
  }
  const teacherRate =
    facts.teacherRateId === old?.teacher_rate_id
      ? old.teacher_rate
      : (
          await trx
            .selectFrom('hour_rate')
            .select('rate')
            .where('id', '=', facts.teacherRateId)
            .where('type', '=', 'TEACHER')
            .where('is_active', '=', true)
            .executeTakeFirst()
        )?.rate;
  if (!teacherRate)
    throw refuse('El precio del profesor no existe o está inactivo.');

  const values = {
    date: facts.date,
    hours: facts.hours,
    teacher_id: facts.teacherId,
    teacher_rate_id: facts.teacherRateId,
    teacher_rate: teacherRate,
  };
  const { id: classId } = await (
    old
      ? trx
          .updateTable('class_session')
          .set(values)
          .where('id', '=', old.id)
          .returning('id')
      : trx.insertInto('class_session').values(values).returning('id')
  ).executeTakeFirstOrThrow();
  const withoutRate: Shortfall[] = [];
  for (const student of locked) {
    if (!rates.has(student.id)) {
      await trx
        .deleteFrom('class_session_student')
        .where('class_session_id', '=', classId)
        .where('student_id', '=', student.id)
        .execute();
      continue;
    }
    const saved = old && oldIds.has(student.id);
    if (!saved)
      await trx
        .insertInto('class_session_student')
        .values({ class_session_id: classId, student_id: student.id })
        .execute();
    const extra = new Decimal(facts.hours).minus(saved ? old.hours : 0);
    if (extra.lt(0))
      await release(trx, classId, student.id, extra.neg().toFixed(2));
    else if (extra.gt(0)) {
      const short = await charge(
        trx,
        classId,
        student,
        extra.toFixed(2),
        rates.get(student.id),
      );
      if (short) withoutRate.push(short);
    }
  }
  return { id: classId, withoutRate };
}

/** Saves a new class, or the edit of a saved one. */
export async function saveClassSession(db: Db, input: ClassSessionInput) {
  return db.transaction().execute(async (trx) => {
    const { id, withoutRate } = await writeClassSession(trx, input);
    if (withoutRate.length)
      throw refuse(
        `Falta el precio de la deuda de: ${withoutRate.map(fullName).join(', ')}.`,
      );
    return { id };
  });
}

/** Runs the save, rolls it back, and returns who needs a debt rate. */
export async function previewClassSession(db: Db, input: ClassSessionInput) {
  const trx = await db.startTransaction().execute();
  try {
    return (await writeClassSession(trx, input)).withoutRate;
  } finally {
    await trx.rollback().execute();
  }
}

/**
 * Locks the class and returns its facts and student ids. Refuses a class that
 * is paid to the teacher. The class lock comes before the student locks in
 * every write to a saved class, so two writes cannot deadlock. The ids come
 * from a second query, after the lock.
 */
async function lockClassSession(trx: Trx, id: string) {
  const row = await trx
    .selectFrom('class_session')
    .select([
      'id',
      'hours',
      'teacher_id',
      'teacher_rate_id',
      'teacher_rate',
      'teacher_payment_id',
    ])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!row) throw refuse('La clase no existe.');
  if (row.teacher_payment_id)
    throw refuse(
      'La clase está pagada al profesor. Primero hay que deshacer el pago.',
    );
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

/**
 * What the teacher earns for a class with this number of students. The query
 * must have the table `class_session`.
 */
export const classTotal = (studentCount: RawBuilder<unknown>) =>
  sql<string>`round(class_session.hours * ${studentCount} * class_session.teacher_rate, 2)`;

/**
 * The unpaid classes of all teachers. The join leaves out a class with no
 * students. Each total is rounded before any sum.
 */
export function allUnpaidClassSessions(db: Db) {
  return db
    .selectFrom('class_session')
    .innerJoin(
      'class_session_student',
      'class_session_student.class_session_id',
      'class_session.id',
    )
    .select([
      'class_session.id',
      'class_session.date',
      'class_session.hours',
      'class_session.teacher_rate as teacherRate',
      sql<number>`count(*)::int`.as('studentCount'),
      classTotal(sql`count(*)`).as('total'),
    ])
    .where('class_session.teacher_payment_id', 'is', null)
    .groupBy('class_session.id');
}

/** The classes that the teacher can be paid for, oldest first. */
export function unpaidClassSessions(db: Db, teacherId: string) {
  return allUnpaidClassSessions(db)
    .where('class_session.teacher_id', '=', teacherId)
    .orderBy('class_session.date')
    .orderBy('class_session.id');
}

const idInSelection = (ids: string[]) =>
  sql<boolean>`class_session.id = any(${ids}::uuid[])`;

/** Computes the total of the chosen classes. The save uses it too. */
export async function quoteTeacherPayment(
  db: Db,
  { teacherId, classSessionIds }: z.infer<typeof teacherPaymentSelection>,
) {
  const sessions = await unpaidClassSessions(db, teacherId)
    .where(idInSelection(classSessionIds))
    .execute();
  if (sessions.length !== classSessionIds.length)
    throw refuse(
      'Hay una clase repetida, ya pagada, sin alumnos o de otro profesor.',
    );
  return { value: Decimal.sum(...sessions.map((s) => s.total)).toFixed(2) };
}

/**
 * Pays the chosen classes. The class locks come first, in id order, so an edit
 * or another payment of the same classes cannot change the total.
 */
export async function createTeacherPayment(
  db: Db,
  { date, paymentMethod, ...selection }: z.infer<typeof teacherPaymentInput>,
) {
  return db.transaction().execute(async (trx) => {
    await trx
      .selectFrom('class_session')
      .select('id')
      .where(idInSelection(selection.classSessionIds))
      .orderBy('id')
      .forUpdate()
      .execute();
    const { value } = await quoteTeacherPayment(trx, selection);
    const payment = await trx
      .insertInto('teacher_payment')
      .values({
        teacher_id: selection.teacherId,
        value,
        date,
        payment_method: paymentMethod,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .updateTable('class_session')
      .set({ teacher_payment_id: payment.id })
      .where(idInSelection(selection.classSessionIds))
      .execute();
    return payment;
  });
}

/** Deletes the payment. Its classes become unpaid and can change again. */
export async function undoTeacherPayment(
  db: Db,
  { id }: z.infer<typeof paymentId>,
) {
  return db.transaction().execute(async (trx) => {
    await trx
      .selectFrom('class_session')
      .select('id')
      .where('teacher_payment_id', '=', id)
      .orderBy('id')
      .forUpdate()
      .execute();
    await trx
      .updateTable('class_session')
      .set({ teacher_payment_id: null })
      .where('teacher_payment_id', '=', id)
      .execute();
    const deleted = await trx
      .deleteFrom('teacher_payment')
      .where('id', '=', id)
      .returning('id')
      .executeTakeFirst();
    if (!deleted) throw refuse('El pago no existe.');
  });
}
