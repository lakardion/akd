import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addStudent, attend, account } = await ledger(db);
const missing = { message: /La clase no existe/ };

test('7e: deleting a class gives its hours back', async () => {
  const ana = await addStudent('3');
  const { id } = await attend(ana, '5', '1000');
  assert.deepEqual(await account(ana), [0, 2, 2000]);
  await api.classSessions.delete({ id });
  assert.deepEqual(await account(ana), [3, 0, 0]);
  await assert.rejects(api.classSessions.single({ id }), missing);
});

test('8a: deleting a class leaves the debts of other classes', async () => {
  const ana = await addStudent();
  const juan = await addStudent('1', 'Juan');
  await attend(ana, '1', '1500');
  const students = [
    { studentId: ana, rate: '1000' },
    { studentId: juan, rate: '1000' },
  ];
  const { id } = await api.classSessions.create({
    ...facts,
    hours: '2',
    students,
  });
  assert.deepEqual(await account(ana), [0, 3, 3500]);
  assert.deepEqual(await account(juan), [0, 1, 1000]);
  await api.classSessions.delete({ id });
  assert.deepEqual(await account(ana), [0, 1, 1500]);
  assert.deepEqual(await account(juan), [1, 0, 0]);
});

test('a class that does not exist is refused', async () => {
  const id = crypto.randomUUID();
  await assert.rejects(api.classSessions.delete({ id }), missing);
  await assert.rejects(api.classSessions.single({ id }), missing);
});

/** Links a teacher payment to the class. */
async function lock(id: string) {
  const payment = await db
    .insertInto('teacher_payment')
    .values({
      teacher_id: facts.teacherId,
      value: '750',
      date: facts.date,
      payment_method: 'CASH',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .updateTable('class_session')
    .set({ teacher_payment_id: payment.id })
    .where('id', '=', id)
    .execute();
}

test('single gives the class, its teacher and its students', async () => {
  const ana = await addStudent();
  /** Juan has the smaller id, so only the name puts Eva first. */
  const [juan, eva] = [await addStudent(), await addStudent()].sort() as [
    string,
    string,
  ];
  for (const [id, name] of [
    [juan, 'Juan'],
    [eva, 'Eva'],
  ])
    await db
      .updateTable('student')
      .set({ name })
      .where('id', '=', id!)
      .execute();
  await db
    .updateTable('student')
    .set({ last_name: 'Paz' })
    .where('id', '=', ana)
    .execute();
  const { id } = await api.classSessions.create({
    ...facts,
    hours: '1.5',
    students: [ana, juan, eva].map((studentId) => ({
      studentId,
      rate: '1000',
    })),
  });
  const expected = {
    id,
    date: facts.date,
    hours: '1.50',
    teacherId: facts.teacherId,
    teacherName: 'Bo',
    teacherLastName: 'Diaz',
    teacherRateId: facts.teacherRateId,
    teacherRateDescription: 'rate',
    teacherRate: '500.00',
    locked: false,
    students: [
      { id: eva, name: 'Eva', lastName: 'Lopez' },
      { id: juan, name: 'Juan', lastName: 'Lopez' },
      { id: ana, name: 'Ana', lastName: 'Paz' },
    ],
  };
  assert.deepEqual(await api.classSessions.single({ id }), expected);
  await lock(id);
  assert.deepEqual(await api.classSessions.single({ id }), {
    ...expected,
    locked: true,
  });
});

test('all pages the classes, newest first', async () => {
  await db.deleteFrom('class_session').execute();
  const create = (date: Date) =>
    api.classSessions.create({ ...facts, date, hours: '1', students: [] });
  const older = await create(new Date('2026-11-01T12:00:00Z'));
  const ids = new Set([older.id]);
  for (let i = 0; i < 16; i++) ids.add((await create(facts.date)).id);
  await lock(older.id);

  const first = await api.classSessions.all({});
  const second = await api.classSessions.all({ cursor: 2 });
  const firstIds = first.classSessions.map((row) => row.id);
  assert.equal(firstIds.length, 15);
  assert.deepEqual(firstIds, [...firstIds].sort().reverse());
  assert.equal(first.nextCursor, 2);
  const [last, oldest] = second.classSessions;
  assert.equal(second.classSessions.length, 2);
  assert.ok(last!.id < firstIds.at(-1)!);
  assert.equal(oldest!.id, older.id);
  assert.equal(second.nextCursor, null);
  assert.deepEqual(new Set([...firstIds, last!.id, oldest!.id]), ids);
  assert.deepEqual(first.classSessions[0], {
    id: firstIds[0],
    date: facts.date,
    hours: '1.00',
    teacherName: 'Bo',
    teacherLastName: 'Diaz',
    locked: false,
  });
  assert.equal(oldest!.locked, true);
});
