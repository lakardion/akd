import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addStudent } = await ledger(db);
const missing = { message: /no existe/ };
const badRequest = { code: 'BAD_REQUEST' };

const addTeacher = async (name = 'Tea', lastName = 'Cher') =>
  (await api.teachers.create({ name, lastName })).id;

/** Adds a class of the teacher. Without students it owes nothing. */
async function classOf(
  teacherId: string,
  hours: string,
  students: string[] = [],
  date = facts.date,
) {
  const { id } = await api.classSessions.create({
    ...facts,
    teacherId,
    date,
    hours,
    students: students.map((studentId) => ({ studentId, rate: '500' })),
  });
  return id;
}

/** Inserts directly, because the API cannot make a payment without a class. */
async function paymentOf(teacherId: string, date: string) {
  const { id } = await db
    .insertInto('teacher_payment')
    .values({
      teacher_id: teacherId,
      value: '10',
      date: new Date(date),
      payment_method: 'CASH',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

const owed = async (id: string) =>
  (await api.teachers.single({ id })).amountOwed;

test('16c: a teacher with a class becomes inactive and keeps the amount owed', async () => {
  const id = await addTeacher();
  await classOf(id, '2', [await addStudent()]);
  await api.teachers.delete({ id });
  const teacher = await api.teachers.single({ id });
  assert.equal(teacher.isActive, false);
  assert.equal(teacher.amountOwed, '1000.00');
});

test('a teacher with only a payment becomes inactive', async () => {
  const id = await addTeacher();
  await paymentOf(id, '2026-12-05T12:00:00Z');
  await api.teachers.delete({ id });
  assert.equal((await api.teachers.single({ id })).isActive, false);
});

test('a teacher with no records is deleted', async () => {
  const id = await addTeacher();
  await api.teachers.delete({ id });
  await assert.rejects(api.teachers.single({ id }), missing);
  const rows = await db.selectFrom('teacher').where('id', '=', id).execute();
  assert.deepEqual(rows, []);
});

test('the amount owed starts from 0, adds the classes and skips paid ones', async () => {
  const id = await addTeacher();
  assert.equal(await owed(id), '0.00');
  const ana = await addStudent();
  const first = await classOf(id, '1', [ana]);
  await classOf(id, '1.5', [ana, await addStudent()]);
  await classOf(id, '3');
  assert.equal(await owed(id), '2000.00');
  await api.teacherPayments.create({
    teacherId: id,
    classSessionIds: [first],
    date: facts.date,
    paymentMethod: 'CASH',
  });
  assert.equal(await owed(id), '1500.00');
});

test('allSearch pages the teachers by last name', async () => {
  const lastNames = Array.from(
    { length: 16 },
    (_, i) => `Pgt${String(i).padStart(2, '0')}`,
  );
  for (const lastName of lastNames) await addTeacher('T', lastName);
  const first = await api.teachers.allSearch({ query: 'Pgt' });
  const second = await api.teachers.allSearch({ query: 'Pgt', cursor: 2 });
  const names = [...first.teachers, ...second.teachers].map((t) => t.lastName);
  assert.deepEqual(names, lastNames);
  assert.equal(first.teachers.length, 15);
  assert.equal(first.nextCursor, 2);
  assert.equal(second.nextCursor, null);
});

test('search ignores case and looks in both names', async () => {
  const id = await addTeacher('Juan', 'Sear');
  for (const query of ['juan', 'SEAR']) {
    const found = await api.teachers.allSearch({ query });
    assert.deepEqual(
      found.teachers.map((t) => t.id),
      [id],
    );
    const picked = await api.teachers.search({ query });
    assert.deepEqual(
      picked.map((t) => t.id),
      [id],
    );
  }
});

test('search ignores accents and the order of the words', async () => {
  const id = await addTeacher('Abril', 'Núñez');
  for (const query of ['nunez', 'abril nunez']) {
    const picked = await api.teachers.search({ query });
    assert.deepEqual(
      picked.map((t) => t.id),
      [id],
      query,
    );
  }
});

test('an inactive teacher is listed but not offered or counted', async () => {
  const id = await addTeacher('Off', 'Inact');
  const before = await api.teachers.count();
  await api.teachers.active({ id, isActive: false });
  const listed = await api.teachers.allSearch({ query: 'Inact' });
  assert.equal(listed.teachers[0]!.isActive, false);
  assert.deepEqual(await api.teachers.search({ query: 'Inact' }), []);
  assert.equal(await api.teachers.count(), before - 1);
  await api.teachers.active({ id, isActive: true });
  assert.equal(await api.teachers.count(), before);
});

test('search gives at most 15 teachers', async () => {
  const lastNames = Array.from(
    { length: 16 },
    (_, i) => `Lim${String(i).padStart(2, '0')}`,
  );
  for (const lastName of [...lastNames].reverse())
    await addTeacher('T', lastName);
  const found = await api.teachers.search({ query: 'Lim' });
  assert.deepEqual(
    found.map((t) => t.lastName),
    lastNames.slice(0, 15),
  );
});

test('14: history has the month of the teacher only, newest first', async () => {
  const id = await addTeacher();
  const other = await addTeacher();
  const ana = await addStudent(undefined, 'Ana', 'Zeta');
  const eva = await addStudent(undefined, 'Eva', 'Alba');
  const at = (date: string) => new Date(date);
  await paymentOf(id, '2026-12-01T02:59:59.999Z');
  await classOf(id, '1', [], at('2026-12-01T02:59:59.999Z'));
  const start = await paymentOf(id, '2026-12-01T03:00:00Z');
  const startClass = await classOf(id, '1', [], at('2026-12-01T03:00:00Z'));
  const session = await classOf(
    id,
    '2',
    [ana, eva],
    at('2026-12-10T12:00:00Z'),
  );
  const end = await paymentOf(id, '2027-01-01T02:59:59.999Z');
  const endClass = await classOf(id, '1', [], at('2027-01-01T02:59:59.999Z'));
  await paymentOf(id, '2027-01-01T03:00:00Z');
  await classOf(id, '1', [], at('2027-01-01T03:00:00Z'));
  await paymentOf(other, '2026-12-10T12:00:00Z');
  await classOf(other, '1', [], at('2026-12-10T12:00:00Z'));
  const history = await api.teachers.history({
    teacherId: id,
    month: '2026-12',
  });
  assert.deepEqual(
    history.map((row) => row.id),
    [end, endClass, session, start, startClass],
  );
  assert.deepEqual(history[0], {
    type: 'payment',
    id: end,
    date: at('2027-01-01T02:59:59.999Z'),
    value: '10.00',
    paymentMethod: 'CASH',
    classCount: 0,
  });
  assert.deepEqual(history[2], {
    type: 'class',
    id: session,
    date: at('2026-12-10T12:00:00Z'),
    hours: '2.00',
    total: '2000.00',
    isGiven: true,
    isPaid: false,
    students: [
      { id: eva, name: 'Eva', lastName: 'Alba' },
      { id: ana, name: 'Ana', lastName: 'Zeta' },
    ],
  });
});

test('create trims, and refuses a blank name and an extra field', async () => {
  const { id } = await api.teachers.create({ name: ' Ana ', lastName: 'Ruiz' });
  assert.equal((await api.teachers.single({ id })).name, 'Ana');
  const input = { name: 'Ana', lastName: 'Ruiz' };
  await assert.rejects(
    api.teachers.create({ ...input, name: ' ' }),
    badRequest,
  );
  await assert.rejects(
    api.teachers.create({ ...input, extra: 1 } as never),
    badRequest,
  );
});

test('edit changes both names', async () => {
  const id = await addTeacher();
  await api.teachers.edit({ id, name: 'Eva', lastName: 'Paz' });
  const teacher = await api.teachers.single({ id });
  assert.deepEqual([teacher.name, teacher.lastName], ['Eva', 'Paz']);
});

test('a teacher that does not exist is refused', async () => {
  const id = crypto.randomUUID();
  const name = { name: 'Ana', lastName: 'Ruiz' };
  await assert.rejects(api.teachers.single({ id }), missing);
  await assert.rejects(api.teachers.edit({ id, ...name }), missing);
  await assert.rejects(api.teachers.active({ id, isActive: true }), missing);
  await assert.rejects(api.teachers.delete({ id }), missing);
});
