import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent, attend, edit, account } =
  await ledger(db);

/** Ana has 3 h and a class of 5 h at 1000: account 0, 2, 2000. */
async function base() {
  const ana = await addStudent('3');
  const { id } = await attend(ana, '5', '1000');
  return { ana, id, only: [{ studentId: ana }] };
}

const addTeacher = async () =>
  (
    await db
      .insertInto('teacher')
      .values({ name: 'Cy', last_name: 'Paz' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
const classOf = (id: string) =>
  db
    .selectFrom('class_session')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
const deactivate = (table: 'student' | 'teacher' | 'hour_rate', id: string) =>
  db
    .updateTable(table)
    .set({ is_active: false })
    .where('id', '=', id)
    .execute();
/** Saves a class for students who each owe at a rate. */
const create = (hours: string, ...students: [string, string][]) =>
  api.classSessions.create({
    ...facts,
    hours,
    students: students.map(([studentId, rate]) => ({ studentId, rate })),
  });
const debtsOf = async (id: string) =>
  (
    await db
      .selectFrom('student_debt')
      .select(['student_id', 'hours', 'rate'])
      .where('class_session_id', '=', id)
      .execute()
  ).map((debt) => [debt.student_id, debt.hours, debt.rate]);

test('6a: more hours grow the unpaid debt at its rate', async () => {
  const { ana, id, only } = await base();
  await edit(id, '6', only);
  assert.deepEqual(await account(ana), [0, 3, 3000]);
  await edit(id, '7', [{ studentId: ana, rate: '1500' }]);
  assert.deepEqual(await account(ana), [0, 4, 4000]);
});

test('6c: an edit after a delete moves only its own hours', async () => {
  const ana = await addStudent('13');
  const first = await attend(ana, '10');
  const { id } = await attend(ana, '5', '1000');
  await api.classSessions.delete(first);
  assert.deepEqual(await account(ana), [10, 2, 2000]);
  await edit(id, '6', [{ studentId: ana }]);
  assert.deepEqual(await account(ana), [9, 2, 2000]);
});

test('6d: more hours that the balance covers make no debt', async () => {
  const ana = await addStudent('6');
  const { id } = await attend(ana, '2');
  await edit(id, '3', [{ studentId: ana }]);
  assert.deepEqual(await account(ana), [3, 0, 0]);
});

test('an edit with a shortfall and no rate is refused', async () => {
  const ana = await addStudent('3');
  const { id } = await attend(ana, '3');
  await assert.rejects(
    edit(id, '4', [{ studentId: ana }]),
    /Falta el precio de la deuda/,
  );
  assert.equal((await classOf(id)).hours, '3.00');
  assert.deepEqual(await account(ana), [0, 0, 0]);
});

test('7a: fewer hours cut the unpaid debt', async () => {
  const { ana, id, only } = await base();
  await edit(id, '4', only);
  assert.deepEqual(await account(ana), [0, 1, 1000]);
});

test('7c: fewer hours delete the debt and return the rest', async () => {
  const { ana, id, only } = await base();
  await edit(id, '1', only);
  assert.deepEqual(await account(ana), [2, 0, 0]);
});

test('7e: removing a student returns the hours and the debt', async () => {
  const { ana, id } = await base();
  await edit(id, '5', []);
  assert.deepEqual(await account(ana), [3, 0, 0]);
});

test('8b: removing a student leaves the other classes alone', async () => {
  const ana = await addStudent();
  const juan = await addStudent(undefined, 'Juan');
  const a = await create('2', [ana, '1000'], [juan, '1000']);
  await create('1', [ana, '1500'], [juan, '1500']);
  await edit(a.id, '2', [{ studentId: juan }]);
  assert.deepEqual(await account(juan), [0, 3, 3500]);
  assert.deepEqual(await account(ana), [0, 1, 1500]);
});

test('an edit of one class leaves the debts of another', async () => {
  const juan = await addStudent(undefined, 'Juan');
  const only = [{ studentId: juan, rate: '1000' }];
  const a = await attend(juan, '2', '1000');
  const b = await attend(juan, '1', '1500');
  await edit(a.id, '3', only);
  await edit(a.id, '1', only);
  assert.deepEqual(await debtsOf(b.id), [[juan, '1.00', '1500.00']]);
  assert.deepEqual(await debtsOf(a.id), [[juan, '1.00', '1000.00']]);
});

test('fewer hours cut only the debt of the student who owes', async () => {
  const ana = await addStudent();
  const juan = await addStudent('2', 'Juan');
  const { id } = await create('3', [ana, '1000'], [juan, '1000']);
  await edit(id, '1', [{ studentId: ana }, { studentId: juan }]);
  assert.deepEqual(await account(ana), [0, 1, 1000]);
  assert.deepEqual(await account(juan), [1, 0, 0]);
});

test('an added student is charged all the hours', async () => {
  const ana = await addStudent('2');
  const juan = await addStudent(undefined, 'Juan');
  const { id } = await attend(ana, '2');
  await edit(id, '3', [
    { studentId: ana, rate: '1000' },
    { studentId: juan, rate: '1000' },
  ]);
  assert.deepEqual(await account(ana), [0, 1, 1000]);
  assert.deepEqual(await account(juan), [0, 3, 3000]);
});

test('the preview of an edit shows the shortfall and saves nothing', async () => {
  const ana = await addStudent('2');
  const { id } = await attend(ana, '2');
  const [short] = await api.classSessions.preview({
    ...facts,
    id,
    hours: '3',
    students: [{ studentId: ana }],
  });
  assert.equal(short?.hours, '1.00');
  assert.equal(short?.name, 'Ana');
  assert.equal((await classOf(id)).hours, '2.00');

  const owing = await base();
  assert.deepEqual(
    await api.classSessions.preview({
      ...facts,
      id: owing.id,
      hours: '6',
      students: owing.only,
    }),
    [],
  );
});

test('an edit keeps the inactive student, teacher and rate', async () => {
  const own = await ledger(db);
  const ana = await own.addStudent('5');
  const { id } = await own.attend(ana, '2');
  await deactivate('student', ana);
  await deactivate('teacher', own.facts.teacherId);
  await deactivate('hour_rate', own.facts.teacherRateId);
  await db
    .updateTable('hour_rate')
    .set({ rate: '600' })
    .where('id', '=', own.facts.teacherRateId)
    .execute();
  await own.edit(id, '3', [{ studentId: ana }]);
  const saved = await classOf(id);
  assert.equal(saved.hours, '3.00');
  assert.equal(saved.teacher_rate, '500.00');
});

test('an edit cannot add an inactive student, teacher or rate', async () => {
  const { id, only } = await base();
  const juan = await addStudent(undefined, 'Juan');
  await deactivate('student', juan);
  const teacher = await addTeacher();
  await deactivate('teacher', teacher);
  const rateId = await addRate('TEACHER', '700');
  await deactivate('hour_rate', rateId);
  const update = (change: object, students = only) =>
    api.classSessions.update({
      ...facts,
      id,
      hours: '5',
      students,
      ...change,
    });
  await assert.rejects(
    update({}, [...only, { studentId: juan }]),
    /alumno inactivo/,
  );
  await assert.rejects(update({ teacherId: teacher }), /profesor no existe/);
  await assert.rejects(
    update({ teacherRateId: rateId }),
    /precio del profesor/,
  );
});

test('an edit saves another date, teacher and active rate', async () => {
  const { id, only } = await base();
  const teacherId = await addTeacher();
  const teacherRateId = await addRate('TEACHER', '700');
  const date = new Date('2026-12-05T12:00:00Z');
  await api.classSessions.update({
    ...facts,
    id,
    date,
    hours: '5',
    teacherId,
    teacherRateId,
    students: only,
  });
  const single = await api.classSessions.single({ id });
  assert.equal(single.teacherRate, '700.00');
  assert.equal(single.teacherId, teacherId);
  assert.deepEqual(single.date, date);
});

test('uppercase ids are the same ids', async () => {
  const { ana, id } = await base();
  await api.classSessions.update({
    date: facts.date,
    id: id.toUpperCase(),
    hours: '5',
    teacherId: facts.teacherId.toUpperCase(),
    teacherRateId: facts.teacherRateId.toUpperCase(),
    students: [{ studentId: ana.toUpperCase() }],
  });
  assert.deepEqual(await account(ana), [0, 2, 2000]);
  const { students } = await api.classSessions.single({ id });
  assert.deepEqual(
    students.map((s) => s.id),
    [ana],
  );
});

test('an update and a preview of a missing class are refused', async () => {
  const input = { ...facts, id: randomUUID(), hours: '1', students: [] };
  await assert.rejects(api.classSessions.update(input), /La clase no existe/);
  await assert.rejects(api.classSessions.preview(input), /La clase no existe/);
});
