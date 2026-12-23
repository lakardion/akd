import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, addRate, addStudent, pay, account } = await ledger(db);

const count = async () =>
  (await db.selectFrom('payment').select('id').execute()).length;
const badInput = { code: 'BAD_REQUEST', message: /invalid|unrecognized/i };

/** Writes a class with one student and an unpaid debt. */
async function addDebt(studentId: string, hours: string, rate: string) {
  const teacher = await db
    .insertInto('teacher')
    .values({ name: 'Bo', last_name: 'Diaz' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const session = await db
    .insertInto('class_session')
    .values({
      date: new Date('2026-12-01T12:00:00Z'),
      hours,
      teacher_id: teacher.id,
      teacher_rate_id: await addRate('TEACHER', '500'),
      teacher_rate: '500',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('class_session_student')
    .values({ class_session_id: session.id, student_id: studentId })
    .execute();
  await db
    .insertInto('student_debt')
    .values({
      class_session_id: session.id,
      student_id: studentId,
      hours,
      rate,
    })
    .execute();
}

test('3c: a payment of 2 h for $0 adds 2 h', async () => {
  const ana = await addStudent('2');
  assert.deepEqual(await account(ana), [2, 0, 0]);
});

for (const hours of ['0', '0.00', '-1', '1.005', 'NaN', '1e3', '1000000', ''])
  test(`a payment of "${hours}" h is refused`, async () => {
    const ana = await addStudent('3');
    const hourRateId = await addRate('STUDENT', '1000');
    await assert.rejects(pay(ana, { hourRateId, hours }), badInput);
    assert.deepEqual(await account(ana), [3, 0, 0]);
  });

test('a payment with a field that sets the value is refused', async () => {
  const ana = await addStudent();
  const hourRateId = await addRate('STUDENT', '1000');
  const input = {
    studentId: ana,
    date: new Date(),
    paymentMethod: 'CASH' as const,
    purchase: { hourRateId, hours: '1' },
  };
  await assert.rejects(
    api.payments.create({ ...input, value: '1' } as typeof input),
    badInput,
  );
  assert.deepEqual(await account(ana), [0, 0, 0]);
});

test('R1 and R2: hours times rate rounds half up', async () => {
  for (const [hours, rate, value, quoted] of [
    ['1.25', '1000.33', '1250.41', '1.25'],
    ['0.5', '0.01', '0.01', '0.50'],
  ] as const) {
    const purchase = { hourRateId: await addRate('STUDENT', rate), hours };
    assert.deepEqual(await api.payments.quote(purchase), {
      hours: quoted,
      value,
    });
    const { id } = await pay(await addStudent(), purchase);
    const saved = await db
      .selectFrom('payment')
      .select('value')
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    assert.equal(saved.value, value);
  }
});

test('R3: each debt rounds before the sum', async () => {
  const ana = await addStudent();
  await addDebt(ana, '0.5', '0.01');
  await addDebt(ana, '0.5', '0.01');
  assert.deepEqual(await account(ana), [0, 1, 0.02]);
});

test('4a: a package adds its hours at its price', async () => {
  const pack = await db
    .insertInto('hour_package')
    .values({ description: 'pack', pack_hours: '10', total_value: '8000' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const purchase = { hourPackageId: pack.id };
  const price = { hours: '10.00', value: '8000.00' };
  assert.deepEqual(await api.payments.quote(purchase), price);
  const ana = await addStudent('1');
  const { id } = await pay(ana, purchase);
  assert.deepEqual(await account(ana), [11, 0, 0]);
  const saved = await db
    .selectFrom('payment')
    .select(['hours', 'value'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
  assert.deepEqual(saved, price);
});

test('4b: a payment is refused while the student has a debt', async () => {
  const ana = await addStudent();
  await addDebt(ana, '2', '1000');
  const purchase = { hourRateId: await addRate('STUDENT', '800'), hours: '10' };
  const before = await count();
  await assert.rejects(pay(ana, purchase), /tiene una deuda/);
  assert.equal(await count(), before);
  assert.deepEqual(await account(ana), [0, 2, 2000]);
});

test('a rate of the other type is refused', async () => {
  const ana = await addStudent();
  const hourRateId = await addRate('TEACHER', '500');
  await assert.rejects(pay(ana, { hourRateId, hours: '1' }), /precio por hora/);
});

test('an inactive rate is refused', async () => {
  const ana = await addStudent();
  const hourRateId = await addRate('STUDENT', '500');
  await db
    .updateTable('hour_rate')
    .set({ is_active: false })
    .where('id', '=', hourRateId)
    .execute();
  await assert.rejects(pay(ana, { hourRateId, hours: '1' }), /precio por hora/);
});

test('a student that does not exist is refused', async () => {
  const hourRateId = await addRate('STUDENT', '500');
  await assert.rejects(
    pay(crypto.randomUUID(), { hourRateId, hours: '1' }),
    /no existe/,
  );
});
