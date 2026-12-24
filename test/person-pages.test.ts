import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { isoDay } from '../src/format.ts';
import { testDb } from './db.ts';
import { hoursFromNow, ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, addRate, addStudent, teach } = await ledger(db);

const badRequest = { code: 'BAD_REQUEST' };
const past = (day: number) => new Date(`2020-06-${day}T12:00:00Z`);
const future = new Date('2099-06-10T12:00:00Z');

const addTeacher = async (lastName: string) =>
  (await api.teachers.create({ name: 'Tea', lastName })).id;
const monthOf = (date: Date) => isoDay(date).slice(0, 7);

test('debts are the owed classes, oldest first', async () => {
  const teacherId = await addTeacher('Debts');
  const studentId = await addStudent('2', 'Sol', 'Debts');
  await teach(teacherId, hoursFromNow(-72), '1', [studentId]);
  const given = hoursFromNow(-48);
  const first = await teach(teacherId, given, '2', [studentId]);
  const coming = hoursFromNow(24);
  const last = await teach(teacherId, coming, '1', [studentId]);
  const running = hoursFromNow(-1);
  const middle = await teach(teacherId, running, '2', [studentId]);
  const debts = await api.students.debts({ studentId });
  const owed = { teacherName: 'Tea', teacherLastName: 'Debts', rate: '100.00' };
  assert.deepEqual(debts, [
    {
      id: first,
      date: given,
      hours: '1.00',
      amount: '100.00',
      isGiven: true,
      ...owed,
    },
    {
      id: middle,
      date: running,
      hours: '2.00',
      amount: '200.00',
      isGiven: false,
      ...owed,
    },
    {
      id: last,
      date: coming,
      hours: '1.00',
      amount: '100.00',
      isGiven: false,
      ...owed,
    },
  ]);
  const single = await api.students.single({ id: studentId });
  assert.deepEqual([single.debtHours, single.debtAmount], ['4.00', '400.00']);
});

test('a paid debt is not owed, and an undone payment is owed again', async () => {
  const teacherId = await addTeacher('Paid');
  const studentId = await addStudent(undefined, 'Sol', 'Paid');
  const date = hoursFromNow(-48);
  const id = await teach(teacherId, date, '1', [studentId]);
  const month = monthOf(date);
  const before = await api.students.debts({ studentId });
  assert.equal(before.length, 1);
  const payment = await api.payments.payDebtTotal({
    studentId,
    date,
    paymentMethod: 'CASH',
  });
  assert.deepEqual(await api.students.debts({ studentId }), []);
  let history = await api.students.history({ studentId, month });
  const paid = history.find((row) => row.type === 'payment');
  assert.ok(paid?.type === 'payment' && paid.id === payment.id);
  assert.equal(paid.isDebtPayment, true);
  const paidClass = history.find((row) => row.type === 'class');
  assert.ok(paidClass?.type === 'class');
  assert.equal(paidClass.id, id);
  assert.deepEqual(
    [paidClass.debtHours, paidClass.debtAmount],
    ['0.00', '0.00'],
  );
  await api.payments.undo({ id: payment.id });
  assert.deepEqual(await api.students.debts({ studentId }), before);
  history = await api.students.history({ studentId, month });
  const owedClass = history.find((row) => row.type === 'class');
  assert.ok(owedClass?.type === 'class');
  assert.deepEqual(
    [owedClass.debtHours, owedClass.debtAmount],
    ['1.00', '100.00'],
  );
});

test('a debt is rounded in debts and in the history', async () => {
  const cheap = await addRate('TEACHER', '0.50');
  const teacherId = await addTeacher('Round');
  const studentId = await addStudent(undefined, 'Sol', 'Round');
  const date = hoursFromNow(-48);
  await teach(teacherId, date, '0.01', [studentId], '0.50', cheap);
  const [debt] = await api.students.debts({ studentId });
  assert.deepEqual([debt!.hours, debt!.amount], ['0.01', '0.01']);
  const [row] = await api.students.history({
    studentId,
    month: monthOf(date),
  });
  assert.ok(row?.type === 'class');
  assert.equal(row.debtAmount, '0.01');
});

test('a coming class is in the history with its debt', async () => {
  const teacherId = await addTeacher('Coming');
  const studentId = await addStudent(undefined, 'Sol', 'Coming');
  await teach(teacherId, future, '1', [studentId]);
  const [row] = await api.students.history({
    studentId,
    month: monthOf(future),
  });
  assert.ok(row?.type === 'class');
  assert.deepEqual(
    [row.teacherId, row.isGiven, row.debtHours, row.debtAmount],
    [teacherId, false, '1.00', '100.00'],
  );
});

test('next lists the running class and no given one', async () => {
  const teacherId = await addTeacher('Next');
  const studentId = await addStudent(undefined, 'Sol', 'Next');
  await teach(teacherId, hoursFromNow(-48), '1', [studentId]);
  const running = await teach(teacherId, hoursFromNow(-1), '2', [studentId]);
  const coming: string[] = [];
  for (const day of [1, 2, 3, 4, 5, 6])
    coming.push(
      await teach(teacherId, hoursFromNow(day * 24), '1', [studentId]),
    );
  const expected = [running, ...coming.slice(0, 4)];
  for (const input of [{ teacherId }, { studentId }]) {
    const rows = await api.classSessions.next(input);
    assert.deepEqual(
      rows.map((row) => row.id),
      expected,
    );
  }
});

test('next by student and by teacher', async () => {
  const mine = await addTeacher('Mine');
  const other = await addTeacher('Other');
  const ana = await addStudent(undefined, 'Ana', 'Zeta');
  const eva = await addStudent(undefined, 'Eva', 'Alba');
  const date = hoursFromNow(24);
  const shared = await teach(other, date, '1', [ana, eva]);
  const empty = await teach(mine, hoursFromNow(48), '1', []);
  const [row] = await api.classSessions.next({ studentId: ana });
  assert.deepEqual(row, {
    id: shared,
    date,
    hours: '1.00',
    teacherName: 'Tea',
    teacherLastName: 'Other',
    students: [
      { id: eva, name: 'Eva', lastName: 'Alba' },
      { id: ana, name: 'Ana', lastName: 'Zeta' },
    ],
  });
  const ofMine = await api.classSessions.next({ teacherId: mine });
  assert.deepEqual(
    ofMine.map((r) => [r.id, r.students]),
    [[empty, []]],
  );
  for (const input of [{ studentId: ana, teacherId: mine }, {}])
    await assert.rejects(api.classSessions.next(input as never), badRequest);
});

test('the history of a teacher has the count, total, given and paid', async () => {
  const teacherId = await addTeacher('History');
  const [ana, eva] = [
    await addStudent(undefined, 'Ana', 'History'),
    await addStudent(undefined, 'Eva', 'History'),
  ];
  const one = await teach(teacherId, past(10), '1', [ana, eva]);
  const two = await teach(teacherId, past(11), '2', [ana]);
  const three = await teach(teacherId, past(12), '1', [ana]);
  const none = await teach(teacherId, past(13), '1', []);
  await teach(teacherId, future, '1', [ana]);
  const payment = await api.teacherPayments.create({
    teacherId,
    classSessionIds: [one, two],
    date: past(15),
    paymentMethod: 'CASH',
  });
  const read = async () =>
    api.teachers.history({ teacherId, month: monthOf(past(10)) });
  const classes = (rows: Awaited<ReturnType<typeof read>>) =>
    rows.flatMap((row) => (row.type === 'class' ? [row] : []));
  let rows = await read();
  const paid = rows.find((row) => row.type === 'payment');
  assert.ok(paid?.type === 'payment');
  assert.equal(paid.classCount, 2);
  const byId = (id: string) => classes(rows).find((row) => row.id === id)!;
  assert.deepEqual(
    [one, two, three, none].map((id) => [byId(id).total, byId(id).isPaid]),
    [
      ['1000.00', true],
      ['1000.00', true],
      ['500.00', false],
      ['0.00', false],
    ],
  );
  assert.equal(
    Number(byId(one).total) + Number(byId(two).total),
    Number(paid.value),
  );
  assert.deepEqual(
    [one, two, three, none].map((id) => byId(id).isGiven),
    [true, true, true, true],
  );
  const [coming] = classes(
    await api.teachers.history({ teacherId, month: monthOf(future) }),
  );
  assert.equal(coming!.isGiven, false);
  await api.teacherPayments.undo({ id: payment.id });
  rows = await read();
  assert.deepEqual(
    [one, two, three, none].map((id) => byId(id).isPaid),
    [false, false, false, false],
  );
});

test('the unpaid classes have their students and if they are given', async () => {
  const teacherId = await addTeacher('Unpaid');
  const students = [
    await addStudent(undefined, 'Sol', 'Zapata'),
    await addStudent(undefined, 'Sol', 'Álvarez'),
    await addStudent(undefined, 'Sol', 'Benítez'),
  ];
  await teach(teacherId, past(10), '1', students);
  await teach(teacherId, future, '1', students);
  const rows = await api.classSessions.unpaid({ teacherId });
  assert.deepEqual(
    rows.map((row) => row.isGiven),
    [true, false],
  );
  for (const row of rows)
    assert.deepEqual(
      row.students.map((s) => s.lastName),
      ['Álvarez', 'Benítez', 'Zapata'],
    );
});
