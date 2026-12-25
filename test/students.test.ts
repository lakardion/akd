import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent, attend } = await ledger(db);
const missing = { message: /no existe/ };
const badRequest = { code: 'BAD_REQUEST' };

/** Removes every student and what depends on them. */
async function reset() {
  await db.deleteFrom('class_session').execute();
  await db.deleteFrom('payment').execute();
  await db.deleteFrom('student').execute();
}

async function payAt(studentId: string, date: string) {
  const hourRateId = await addRate('STUDENT', '50');
  const { id } = await api.payments.create({
    studentId,
    date: new Date(date),
    paymentMethod: 'CASH',
    purchase: { hourRateId, hours: '2' },
  });
  return id;
}

async function classAt(studentId: string, date: string) {
  const { id } = await api.classSessions.create({
    ...facts,
    date: new Date(date),
    hours: '1',
    students: [{ studentId }],
  });
  return id;
}

/** Adds a payment and a class of the student at the date. */
const recordsAt = async (studentId: string, date: string) => [
  await payAt(studentId, date),
  await classAt(studentId, date),
];

const historyIds = async (studentId: string, month: string) =>
  (await api.students.history({ studentId, month })).map((row) => row.id);

test('16a: a student with a debt becomes inactive and keeps the debt', async () => {
  const ana = await addStudent('3');
  await attend(ana, '5', '1000');
  await api.students.delete({ id: ana });
  const student = await api.students.single({ id: ana });
  assert.equal(student.isActive, false);
  assert.deepEqual(
    [student.balance, student.debtHours, student.debtAmount].map(Number),
    [0, 2, 2000],
  );
});

test('a student with only a payment or only a class is deactivated', async () => {
  const paid = await addStudent('1');
  const owing = await addStudent();
  await attend(owing, '1', '1000');
  for (const id of [paid, owing]) {
    await api.students.delete({ id });
    assert.equal((await api.students.single({ id })).isActive, false);
  }
});

test('16b: a student with no records is deleted', async () => {
  const id = await addStudent(undefined, 'Zoe', 'Zeta');
  await api.students.delete({ id });
  await assert.rejects(api.students.single({ id }), missing);
  const rows = await db.selectFrom('student').where('id', '=', id).execute();
  assert.deepEqual(rows, []);
});

test('14a, 14b: the month limits are midnight in Argentina, both included and excluded', async () => {
  const ana = await addStudent();
  const november = await recordsAt(ana, '2026-12-01T02:59:59.999Z');
  const december = await recordsAt(ana, '2026-12-01T03:00:00Z');
  const lateDecember = await recordsAt(ana, '2027-01-01T02:30:00Z');
  const january = await recordsAt(ana, '2027-01-01T03:00:00Z');
  assert.deepEqual(await historyIds(ana, '2026-11'), november);
  assert.deepEqual(await historyIds(ana, '2026-12'), [
    ...lateDecember,
    ...december,
  ]);
  assert.deepEqual(await historyIds(ana, '2027-01'), january);
});

test('history is newest first and only of the student', async () => {
  const ana = await addStudent();
  const other = await addStudent();
  const first = await payAt(ana, '2026-12-05T12:00:00Z');
  const session = await classAt(ana, '2026-12-10T12:00:00Z');
  const last = await payAt(ana, '2026-12-20T12:00:00Z');
  await recordsAt(other, '2026-12-10T12:00:00Z');
  const history = await api.students.history({
    studentId: ana,
    month: '2026-12',
  });
  const payment = {
    hours: '2.00',
    value: '100.00',
    paymentMethod: 'CASH',
    isDebtPayment: false,
  };
  assert.deepEqual(history, [
    {
      type: 'payment',
      id: last,
      date: new Date('2026-12-20T12:00:00Z'),
      ...payment,
    },
    {
      type: 'class',
      id: session,
      date: new Date('2026-12-10T12:00:00Z'),
      hours: '1.00',
      teacherId: facts.teacherId,
      teacherName: 'Bo',
      teacherLastName: 'Diaz',
      isGiven: true,
      debtHours: '0.00',
      debtAmount: '0.00',
    },
    {
      type: 'payment',
      id: first,
      date: new Date('2026-12-05T12:00:00Z'),
      ...payment,
    },
  ]);
});

test('a month that is not yyyy-MM is refused', async () => {
  const studentId = crypto.randomUUID();
  for (const month of ['2026-13', '26-12', '2026-1'])
    await assert.rejects(
      api.students.history({ studentId, month }),
      badRequest,
    );
});

test('search ignores case, looks in both names and escapes the pattern', async () => {
  await reset();
  await addStudent(undefined, 'Juan');
  await addStudent(undefined, '100%', 'Paz');
  await addStudent(undefined, 'a_b', 'Paz');
  await addStudent(undefined, 'Sol', 'Ruiz%');
  const find = async (query: string) =>
    (await api.students.allSearch({ query })).students.map((s) => s.name);
  assert.deepEqual(await find('juan'), ['Juan']);
  assert.deepEqual(await find('LOPEZ'), ['Juan']);
  for (const fullName of ['juan lopez', 'Lopez Juan', 'Lopez Jua'])
    assert.deepEqual(await find(fullName), ['Juan']);
  assert.deepEqual(await find('%'), ['100%', 'Sol']);
  assert.deepEqual(await find('_'), ['a_b']);
  assert.deepEqual(await find('\\'), []);
});

test('search ignores accents and the order of the words', async () => {
  await reset();
  await addStudent(undefined, 'Abril', 'Acuña');
  const find = async (query: string) =>
    (await api.students.allSearch({ query })).students.map((s) => s.name);
  for (const query of ['acuna', 'abril acuna', 'Acuña Abril', 'ACUÑA'])
    assert.deepEqual(await find(query), ['Abril'], query);
  assert.deepEqual(await find('abril paz'), []);
});

test('allSearch pages the students by last name', async () => {
  await reset();
  const lastNames = Array.from(
    { length: 17 },
    (_, i) => `Pg${String(i).padStart(2, '0')}`,
  );
  for (const lastName of lastNames) await addStudent(undefined, 'S', lastName);
  const first = await api.students.allSearch({});
  const second = await api.students.allSearch({ cursor: 2 });
  const names = [...first.students, ...second.students].map((s) => s.lastName);
  assert.deepEqual(names, lastNames);
  assert.equal(first.students.length, 15);
  assert.equal(second.students.length, 2);
  assert.equal(first.nextCursor, 2);
  assert.equal(second.nextCursor, null);
});

test('allSearch can leave out the inactive and shows the account', async () => {
  await reset();
  const ana = await addStudent('3');
  const eva = await addStudent();
  await attend(eva, '1', '1000');
  await api.students.active({ id: eva, isActive: false });
  const find = async (activeOnly: boolean) =>
    (await api.students.allSearch({ activeOnly })).students;
  assert.deepEqual(
    (await find(true)).map((s) => s.id),
    [ana],
  );
  const all = await find(false);
  assert.deepEqual(
    all.map((s) => [
      s.id,
      s.isActive,
      Number(s.balance),
      Number(s.debtHours),
      Number(s.debtAmount),
    ]),
    [
      [ana, true, 3, 0, 0],
      [eva, false, 0, 1, 1000],
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
});

test('create trims the name, keeps the texts and stores an empty one as null', async () => {
  const { id } = await api.students.create({
    name: ' Ana ',
    lastName: 'Ruiz',
    university: '',
    faculty: 'F',
  });
  const student = await api.students.single({ id });
  assert.deepEqual(
    [student.name, student.university, student.faculty, student.course],
    ['Ana', null, 'F', null],
  );
});

test('create refuses a blank name and an extra field', async () => {
  const input = { name: 'Ana', lastName: 'Ruiz' };
  await assert.rejects(
    api.students.create({ ...input, name: ' ' }),
    badRequest,
  );
  await assert.rejects(
    api.students.create({ ...input, extra: 1 } as never),
    badRequest,
  );
});

test('edit changes, clears with an empty text or null, and keeps the texts', async () => {
  const { id } = await api.students.create({
    name: 'Ana',
    lastName: 'Ruiz',
    university: 'U',
    faculty: 'F',
    course: 'C',
  });
  await api.students.edit({
    id,
    name: 'Eva',
    lastName: 'Paz',
    university: '',
    faculty: null,
  });
  const student = await api.students.single({ id });
  assert.deepEqual(
    [student.name, student.lastName, student.university, student.faculty],
    ['Eva', 'Paz', null, null],
  );
  assert.equal(student.course, 'C');
});

test('active turns a student off and on', async () => {
  const id = await addStudent();
  await api.students.active({ id, isActive: false });
  assert.equal((await api.students.single({ id })).isActive, false);
  await api.students.active({ id, isActive: true });
  assert.equal((await api.students.single({ id })).isActive, true);
});

test('a student that does not exist is refused', async () => {
  const id = crypto.randomUUID();
  const name = { name: 'Ana', lastName: 'Ruiz' };
  await assert.rejects(api.students.single({ id }), missing);
  await assert.rejects(api.students.edit({ id, ...name }), missing);
  await assert.rejects(api.students.active({ id, isActive: true }), missing);
  await assert.rejects(api.students.delete({ id }), missing);
});
