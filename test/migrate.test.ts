import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'kysely';
import { migrate } from '../scripts/migrate.ts';
import { emptyDb, testDb } from './db.ts';

test('migrate applies once and a second run changes nothing', async () => {
  const db = emptyDb();
  assert.deepEqual(await migrate(db), ['0001_init']);
  assert.deepEqual(await migrate(db), []);
  await db.destroy();
});

test('a failed migration rolls back', async () => {
  const db = emptyDb();
  await sql`create table class_session (id int)`.execute(db);
  await assert.rejects(migrate(db), /already exists/);
  await assert.rejects(
    sql`select 1 from student`.execute(db),
    /does not exist/,
  );
  await db.destroy();
});

test('every table takes a full row and the view gives balance and debt', async () => {
  const db = await testDb();
  const date = new Date('2026-01-02T03:04:05Z');
  const { id: student_id } = await db
    .insertInto('student')
    .values({
      name: 'Ana',
      last_name: 'Lopez',
      university: 'U',
      faculty: 'F',
      course: 'C',
      is_active: true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: teacher_id } = await db
    .insertInto('teacher')
    .values({ name: 'Bo', last_name: 'Diaz', is_active: true })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: teacher_rate_id } = await db
    .insertInto('hour_rate')
    .values({
      type: 'TEACHER',
      description: 'rate',
      rate: '500.00',
      is_active: true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('hour_package')
    .values({
      description: 'pack',
      pack_hours: '10.00',
      total_value: '9000.00',
    })
    .execute();
  const payment = await db
    .insertInto('payment')
    .values({
      student_id,
      hours: '3.00',
      value: '3000.00',
      date,
      payment_method: 'CASH',
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  const { id: teacher_payment_id } = await db
    .insertInto('teacher_payment')
    .values({
      teacher_id,
      value: '2500.00',
      date,
      payment_method: 'TRANSFER',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: class_session_id } = await db
    .insertInto('class_session')
    .values({
      date,
      hours: '5.00',
      teacher_id,
      teacher_rate_id,
      teacher_rate: '500.00',
      teacher_payment_id,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('class_session_student')
    .values({ class_session_id, student_id })
    .execute();
  await db
    .insertInto('student_debt')
    .values({
      class_session_id,
      student_id,
      hours: '2.00',
      rate: '1000.00',
      payment_id: null,
      created_at: date,
    })
    .execute();

  const account = await db
    .selectFrom('student_account')
    .selectAll()
    .where('student_id', '=', student_id)
    .executeTakeFirstOrThrow();
  assert.equal(Number(account.balance), 0);
  assert.equal(Number(account.debt_hours), 2);
  assert.equal(Number(account.debt_amount), 2000);
  assert.equal(payment.hours, '3.00');
  assert.ok(payment.date instanceof Date);
  const { count } = await db
    .selectFrom('payment')
    .select(sql<string>`count(*)`.as('count'))
    .executeTakeFirstOrThrow();
  assert.equal(count, '1');
  await db.destroy();
});
