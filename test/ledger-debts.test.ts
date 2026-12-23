import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent, attend, edit, pay, payDebt, account } =
  await ledger(db);
const rateId = await addRate('STUDENT', '100');

/** Ana has 3 h and a class of 5 h at 1000. She pays the debt of 2 h. */
async function paidBase() {
  const ana = await addStudent('3');
  const { id } = await attend(ana, '5', '1000');
  const debtPayment = (await payDebt(ana)).id;
  return { ana, id, debtPayment, only: [{ studentId: ana }] };
}

/** Hours, rate and paid flag of the debts of a class, oldest first. */
const debtStates = async (id: string) =>
  (
    await db
      .selectFrom('student_debt')
      .select(['hours', 'rate', 'payment_id'])
      .where('class_session_id', '=', id)
      .orderBy('created_at')
      .execute()
  ).map((d) => [Number(d.hours), Number(d.rate), d.payment_id !== null]);
const paymentCount = async (studentId: string) =>
  (await db.selectFrom('payment').where('student_id', '=', studentId).execute())
    .length;

test('2b, 2c, 7f: a debt payment keeps the hours until the student leaves', async () => {
  const { ana, id } = await paidBase();
  assert.deepEqual(await account(ana), [0, 0, 0]);
  await edit(id, '5', []);
  assert.deepEqual(await account(ana), [5, 0, 0]);
});

test('6b: more hours after a payment make a new debt', async () => {
  const { ana, id } = await paidBase();
  await edit(id, '6', [{ studentId: ana, rate: '1500' }]);
  assert.deepEqual(await account(ana), [0, 1, 1500]);
  assert.deepEqual(await debtStates(id), [
    [2, 1000, true],
    [1, 1500, false],
  ]);
});

test('7b: fewer hours cut a paid debt', async () => {
  const { ana, id, only } = await paidBase();
  await edit(id, '4', only);
  assert.deepEqual(await account(ana), [1, 0, 0]);
  assert.deepEqual(await debtStates(id), [[1, 1000, true]]);
});

test('7d: fewer hours delete a paid debt', async () => {
  const { ana, id, only } = await paidBase();
  await edit(id, '1', only);
  assert.deepEqual(await account(ana), [4, 0, 0]);
  assert.deepEqual(await debtStates(id), []);
});

test('7f: deleting a paid class returns all the hours', async () => {
  const { ana, id } = await paidBase();
  await api.classSessions.delete({ id });
  assert.deepEqual(await account(ana), [5, 0, 0]);
});

test('fewer hours cut the unpaid debt, then the newest paid one', async () => {
  const ana = await addStudent();
  const { id } = await attend(ana, '1', '1000');
  const first = await payDebt(ana);
  await edit(id, '3', [{ studentId: ana, rate: '1500' }]);
  await payDebt(ana);
  await edit(id, '6', [{ studentId: ana, rate: '2000' }]);
  await payDebt(ana);
  await api.payments.undo(first);
  await edit(id, '4', [{ studentId: ana }]);
  assert.deepEqual(await debtStates(id), [
    [2, 1500, true],
    [2, 2000, true],
  ]);
  assert.deepEqual(await account(ana), [1, 0, 0]);
});

test('9a: a debt payment takes the unpaid debts of one student', async () => {
  const ana = await addStudent();
  const juan = await addStudent(undefined, 'Juan');
  await attend(juan, '1', '1000');
  const old = await attend(ana, '1', '1000');
  const first = await payDebt(ana);
  await attend(ana, '2', '1000');
  await attend(ana, '1', '1500');
  const payment = await payDebt(ana);
  const row = await db
    .selectFrom('payment')
    .select(['hours', 'value'])
    .where('id', '=', payment.id)
    .executeTakeFirstOrThrow();
  assert.deepEqual(row, { hours: '3.00', value: '3500.00' });
  assert.equal(await paymentCount(ana), 2);
  assert.deepEqual(await account(ana), [0, 0, 0]);
  const kept = await db
    .selectFrom('student_debt')
    .select('payment_id')
    .where('class_session_id', '=', old.id)
    .execute();
  assert.deepEqual(kept, [{ payment_id: first.id }]);
  assert.deepEqual(await account(juan), [0, 1, 1000]);
});

test('9b: a student with no unpaid debt cannot pay', async () => {
  const none = await addStudent();
  await assert.rejects(payDebt(none), /no tiene deudas/);
  const { ana } = await paidBase();
  await assert.rejects(payDebt(ana), /no tiene deudas/);
  assert.equal(await paymentCount(ana), 2);
});

test('10a: an undo deletes a payment of hours', async () => {
  const ana = await addStudent('1');
  const { id } = await pay(ana, { hourRateId: rateId, hours: '10' });
  assert.deepEqual(await account(ana), [11, 0, 0]);
  await api.payments.undo({ id });
  assert.deepEqual(await account(ana), [1, 0, 0]);
});

test('10b: an undo is refused when the hours are spent', async () => {
  const ana = await addStudent();
  const { id } = await pay(ana, { hourRateId: rateId, hours: '10' });
  await attend(ana, '6');
  await assert.rejects(api.payments.undo({ id }), /ya usó horas/);
  assert.deepEqual(await account(ana), [4, 0, 0]);
  assert.equal(await paymentCount(ana), 1);
});

test('10c: an undo makes the debt unpaid again', async () => {
  const { ana, debtPayment } = await paidBase();
  await api.payments.undo({ id: debtPayment });
  assert.deepEqual(await account(ana), [0, 2, 2000]);
});

test('10d: an undo after fewer hours frees the cut debt', async () => {
  const { ana, id, debtPayment, only } = await paidBase();
  await edit(id, '4', only);
  await api.payments.undo({ id: debtPayment });
  assert.deepEqual(await account(ana), [0, 1, 1000]);
});

test('10e: an undo after the class is deleted returns the hours', async () => {
  const { ana, id, debtPayment } = await paidBase();
  await api.classSessions.delete({ id });
  await api.payments.undo({ id: debtPayment });
  assert.deepEqual(await account(ana), [3, 0, 0]);
});

test('10f: an undo merges a debt into the unpaid one of its class', async () => {
  const { ana, id, debtPayment } = await paidBase();
  await edit(id, '6', [{ studentId: ana, rate: '1500' }]);
  await api.payments.undo({ id: debtPayment });
  assert.deepEqual(await account(ana), [0, 3, 3000]);
  assert.deepEqual(await debtStates(id), [[3, 1000, false]]);
});

test('10g: an undo is refused when the debt hours were spent', async () => {
  const { ana, id, debtPayment, only } = await paidBase();
  await edit(id, '4', only);
  await edit(id, '5', only);
  await assert.rejects(api.payments.undo({ id: debtPayment }), /ya usó horas/);
  assert.deepEqual(await account(ana), [0, 0, 0]);
  assert.deepEqual(await debtStates(id), [[1, 1000, true]]);
});

test('an undo merges into the older unpaid debt', async () => {
  const { ana, id, debtPayment } = await paidBase();
  await edit(id, '6', [{ studentId: ana, rate: '1500' }]);
  const second = await payDebt(ana);
  await api.payments.undo({ id: debtPayment });
  await api.payments.undo(second);
  assert.deepEqual(await debtStates(id), [[3, 1000, false]]);
});

test('an undo merges only the debts of its student', async () => {
  const ana = await addStudent();
  const juan = await addStudent(undefined, 'Juan');
  const { id } = await attend(juan, '2', '1000');
  await edit(id, '2', [{ studentId: juan }, { studentId: ana, rate: '1000' }]);
  await api.payments.undo(await payDebt(ana));
  assert.deepEqual(await account(ana), [0, 2, 2000]);
  assert.deepEqual(await account(juan), [0, 2, 2000]);
});

test('an undo keeps the debts of two classes apart', async () => {
  const ana = await addStudent();
  const a = await attend(ana, '2', '1000');
  const b = await attend(ana, '1', '1500');
  await api.payments.undo(await payDebt(ana));
  assert.deepEqual(await debtStates(a.id), [[2, 1000, false]]);
  assert.deepEqual(await debtStates(b.id), [[1, 1500, false]]);
});

test('bad requests are refused', async () => {
  await assert.rejects(
    api.payments.undo({ id: randomUUID() }),
    /El pago no existe/,
  );
  await assert.rejects(
    api.payments.payDebtTotal({
      studentId: await addStudent(),
      date: facts.date,
      paymentMethod: 'CASH',
      value: '5',
    } as never),
    /Unrecognized key/,
  );
});
