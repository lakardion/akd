import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { instant, thisMonth } from '../src/format.ts';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent } = await ledger(db);

const hour = 3_600_000;
const from = (hours: number) => new Date(Date.now() + hours * hour);
const monthStart = instant(`${thisMonth()}-01`);

const addTeacher = async (lastName: string) =>
  (await api.teachers.create({ name: 'Tea', lastName })).id;
const teach = async (
  teacherId: string,
  date: Date,
  hours: string,
  students: string[],
  rate = '100',
  teacherRateId = facts.teacherRateId,
) =>
  (
    await api.classSessions.create({
      ...facts,
      teacherId,
      teacherRateId,
      date,
      hours,
      students: students.map((studentId) => ({ studentId, rate })),
    })
  ).id;
const teacherRow = async (lastName: string) =>
  (await api.teachers.list()).find((row) => row.lastName === lastName)!;
const studentRow = async (lastName: string) =>
  (await api.students.list()).find((row) => row.lastName === lastName)!;

test('given, running and coming classes are split', async () => {
  const teacherId = await addTeacher('Alfa');
  const studentId = await addStudent(undefined, 'Sol', 'Alfa');
  const given = from(-48);
  await teach(teacherId, given, '1', [studentId]);
  await teach(teacherId, from(-1), '2', [studentId]);
  await teach(teacherId, from(24), '1', [studentId]);
  const row = await teacherRow('Alfa');
  assert.deepEqual(
    [row.givenAmount, row.givenClasses, row.comingAmount, row.comingClasses],
    ['500.00', 1, '1500.00', 2],
  );
  assert.deepEqual(row.unpaidSince, given);
  const student = await studentRow('Alfa');
  assert.deepEqual(
    [
      student.debtHours,
      student.debtAmount,
      student.debtClasses,
      student.debtSince,
    ],
    ['4.00', '400.00', 3, given],
  );
  assert.deepEqual(
    [student.comingDebtHours, student.comingDebtAmount],
    ['3.00', '300.00'],
  );
});

test('only a given class from before this month is due', async () => {
  const teacherId = await addTeacher('Beta');
  const studentId = await addStudent(undefined, 'Sol', 'Beta');
  const teachBriefly = (date: Date) =>
    teach(teacherId, date, '0.01', [studentId]);
  await teachBriefly(new Date(monthStart.getTime() - 1));
  await teachBriefly(monthStart);
  await teach(teacherId, new Date(monthStart.getTime() - hour), '800', [
    studentId,
  ]);
  const row = await teacherRow('Beta');
  assert.deepEqual(
    [row.givenClasses, row.dueClasses, row.dueAmount, row.comingClasses],
    [2, 1, '5.00', 1],
  );
});

test('a class with no students adds nothing', async () => {
  await teach(await addTeacher('Gama'), from(-48), '2', []);
  const row = await teacherRow('Gama');
  assert.deepEqual(
    [row.givenAmount, row.givenClasses, row.unpaidSince],
    ['0.00', 0, null],
  );
});

test('each class is rounded before the sum', async () => {
  const cheap = await addRate('TEACHER', '0.50');
  const teacherId = await addTeacher('Delta');
  const studentId = await addStudent(undefined, 'Sol', 'Delta');
  for (const when of [-48, -49])
    await teach(teacherId, from(when), '0.01', [studentId], '0.50', cheap);
  for (const when of [24, 25])
    await teach(teacherId, from(when), '0.01', [studentId], '0.50', cheap);
  assert.equal((await teacherRow('Delta')).givenAmount, '0.02');
  const student = await studentRow('Delta');
  assert.equal(student.comingDebtAmount, '0.02');
  assert.equal(student.debtAmount, '0.04');
});

test('a debt of 0.00 still counts as a class', async () => {
  const studentId = await addStudent(undefined, 'Sol', 'Eps');
  const date = from(-48);
  await teach(await addTeacher('Eps'), date, '0.01', [studentId], '0.01');
  const row = await studentRow('Eps');
  assert.deepEqual(
    [row.debtHours, row.debtAmount, row.debtClasses, row.debtSince],
    ['0.01', '0.00', 1, date],
  );
  assert.deepEqual(
    [row.comingDebtHours, row.comingDebtAmount],
    ['0.00', '0.00'],
  );
});

test('an inactive person stays in the lists', async () => {
  const teacherId = await addTeacher('Zeta');
  const studentId = await addStudent(undefined, 'Sol', 'Zeta');
  await teach(teacherId, from(-48), '1', [studentId]);
  await api.teachers.delete({ id: teacherId });
  await api.students.delete({ id: studentId });
  const teacher = await teacherRow('Zeta');
  assert.deepEqual([teacher.isActive, teacher.givenAmount], [false, '500.00']);
  const student = await studentRow('Zeta');
  assert.deepEqual([student.isActive, student.debtAmount], [false, '100.00']);
});

test('a paid debt and a paid class do not count', async () => {
  const teacherId = await addTeacher('Eta');
  const studentId = await addStudent(undefined, 'Sol', 'Eta');
  const id = await teach(teacherId, from(-48), '1', [studentId]);
  await api.payments.payDebtTotal({
    studentId,
    date: facts.date,
    paymentMethod: 'CASH',
  });
  await api.teacherPayments.create({
    teacherId,
    classSessionIds: [id],
    date: facts.date,
    paymentMethod: 'CASH',
  });
  const teacher = await teacherRow('Eta');
  assert.deepEqual(
    [teacher.givenAmount, teacher.givenClasses, teacher.unpaidSince],
    ['0.00', 0, null],
  );
  const student = await studentRow('Eta');
  assert.deepEqual(
    [Number(student.debtAmount), student.debtClasses, student.debtSince],
    [0, 0, null],
  );
});

test('the lists are by surname, with no regard to accents or case', async () => {
  for (const lastName of ['Zapata', 'de la Cruz', 'Benítez', 'Álvarez']) {
    await addTeacher(lastName);
    await addStudent(undefined, 'Sol', lastName);
  }
  const expected = ['Álvarez', 'Benítez', 'de la Cruz', 'Zapata'];
  const among = (rows: { lastName: string }[]) =>
    rows.map((row) => row.lastName).filter((n) => expected.includes(n));
  assert.deepEqual(among(await api.teachers.list()), expected);
  assert.deepEqual(among(await api.students.list()), expected);
});

test('the lists match single and the unpaid classes', async () => {
  const teachers = await api.teachers.list();
  const students = await api.students.list();
  for (const row of teachers) {
    const unpaid = await api.classSessions.unpaid({ teacherId: row.id });
    const total = unpaid.reduce((sum, c) => sum + Number(c.total), 0);
    assert.equal(Number(row.givenAmount) + Number(row.comingAmount), total);
    const { amountOwed, ...single } = await api.teachers.single({ id: row.id });
    assert.equal(Number(amountOwed), total);
    assert.deepEqual(single, row);
  }
  for (const row of students)
    assert.deepEqual(await api.students.single({ id: row.id }), row);
});
