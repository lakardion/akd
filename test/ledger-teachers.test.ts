import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());

/** A new teacher at 500 and 4 students with 20 h each. */
async function base() {
  const actions = await ledger(db);
  const { api, facts, addStudent } = actions;
  const students: string[] = [];
  for (const name of ['A', 'B', 'C', 'D'])
    students.push(await addStudent('20', name));
  const studentsOf = (count: number) =>
    students.slice(0, count).map((studentId) => ({ studentId }));
  const teacherId = facts.teacherId;
  return {
    ...actions,
    teacherId,
    students,
    studentsOf,
    /** Creates a class for the first `count` students. */
    async teach(
      hours: string,
      count: number,
      override?: Partial<typeof facts>,
    ) {
      const { id } = await api.classSessions.create({
        ...facts,
        ...override,
        hours,
        students: studentsOf(count),
      });
      return id;
    },
    payTeacher: (ids: string[]) =>
      api.teacherPayments.create({
        teacherId,
        classSessionIds: ids,
        date: facts.date,
        paymentMethod: 'CASH',
      }),
    quote: (ids: string[]) =>
      api.teacherPayments.quote({ teacherId, classSessionIds: ids }),
    /** `[id, total]` of the unpaid classes. */
    async unpaid() {
      const rows = await api.classSessions.unpaid({ teacherId });
      return rows.map((row) => [row.id, row.total]);
    },
  };
}

const payments = (teacherId: string) =>
  db
    .selectFrom('teacher_payment')
    .selectAll()
    .where('teacher_id', '=', teacherId)
    .execute();

test('11a: an unpaid class shows its hours, students and total', async () => {
  const { api, teacherId, teach, facts, students } = await base();
  const id = await teach('2', 4);
  assert.deepEqual(await api.classSessions.unpaid({ teacherId }), [
    {
      id,
      date: facts.date,
      hours: '2.00',
      teacherRate: '500.00',
      studentCount: 4,
      total: '4000.00',
      isGiven: true,
      students: students.map((id, i) => ({
        id,
        name: 'ABCD'[i],
        lastName: 'Lopez',
      })),
    },
  ]);
});

test('11b: a rate change keeps the rate of a saved class', async () => {
  const { api, facts, teacherId, teach, studentsOf, unpaid } = await base();
  const id = await teach('2', 4);
  await db
    .updateTable('hour_rate')
    .set({ rate: '600' })
    .where('id', '=', facts.teacherRateId)
    .execute();
  const date = new Date('2026-12-02T12:00:00Z');
  await api.classSessions.update({
    ...facts,
    id,
    date,
    hours: '2',
    students: studentsOf(4),
  });
  assert.deepEqual(await unpaid(), [[id, '4000.00']]);
  const [row] = await api.classSessions.unpaid({ teacherId });
  assert.deepEqual(row!.date, date);
});

test('11c: a class with no students cannot be paid', async () => {
  const { api, facts, quote, unpaid, payTeacher, teacherId } = await base();
  const { id } = await api.classSessions.create({
    ...facts,
    hours: '2',
    students: [],
  });
  assert.deepEqual(await unpaid(), []);
  await assert.rejects(payTeacher([id]), /sin alumnos/);
  await assert.rejects(quote([id]), /sin alumnos/);
  assert.deepEqual(await payments(teacherId), []);
});

test('the oldest class comes first', async () => {
  const { teach, unpaid } = await base();
  const late = await teach('1', 1, { date: new Date('2026-12-05T12:00:00Z') });
  const early = await teach('1', 1, { date: new Date('2026-12-03T12:00:00Z') });
  assert.deepEqual(
    (await unpaid()).map(([id]) => id),
    [early, late],
  );
});

test('each class total is rounded before the sum', async () => {
  const { teach, addRate, unpaid, quote } = await base();
  const teacherRateId = await addRate('TEACHER', '0.01');
  const a = await teach('0.5', 1, { teacherRateId });
  const b = await teach('0.5', 1, { teacherRateId });
  assert.deepEqual(
    (await unpaid()).map(([, total]) => total),
    ['0.01', '0.01'],
  );
  assert.deepEqual(await quote([a, b]), { value: '0.02' });
});

test('12a: a payment locks the chosen classes and nothing else', async () => {
  const { api, facts, teacherId, teach, quote, payTeacher, unpaid } =
    await base();
  const a = await teach('2', 4);
  const b = await teach('1', 2);
  const c = await teach('1', 1);
  assert.deepEqual(await quote([a, b]), { value: '5000.00' });
  const { id } = await payTeacher([a, b]);
  assert.deepEqual(await payments(teacherId), [
    {
      id,
      teacher_id: teacherId,
      value: '5000.00',
      date: facts.date,
      payment_method: 'CASH',
    },
  ]);
  for (const classId of [a, b])
    assert.equal(
      (await api.classSessions.single({ id: classId })).locked,
      true,
    );
  assert.equal((await api.classSessions.single({ id: c })).locked, false);
  assert.deepEqual(await unpaid(), [[c, '500.00']]);
});

test('12b: a paid class cannot be paid again', async () => {
  const { teacherId, teach, quote, payTeacher, unpaid } = await base();
  const a = await teach('2', 4);
  const b = await teach('1', 1);
  await payTeacher([a]);
  await assert.rejects(quote([a, b]), /ya pagada/);
  await assert.rejects(payTeacher([a, b]), /ya pagada/);
  assert.deepEqual(await unpaid(), [[b, '500.00']]);
  assert.equal((await payments(teacherId)).length, 1);
});

test('12c: a class of another teacher cannot be paid', async () => {
  const { teacherId, teach, quote, payTeacher, unpaid } = await base();
  const other = await base();
  const own = await teach('1', 1);
  const foreign = await other.teach('1', 1);
  await assert.rejects(quote([own, foreign]), /otro profesor/);
  await assert.rejects(payTeacher([own, foreign]), /otro profesor/);
  assert.deepEqual(await unpaid(), [[own, '500.00']]);
  assert.deepEqual(await other.unpaid(), [[foreign, '500.00']]);
  assert.deepEqual(await payments(teacherId), []);
});

test('bad selections are refused', async () => {
  const { api, teacherId, teach, payTeacher, quote, facts } = await base();
  const a = await teach('1', 1);
  const bad = (run: Promise<unknown>) =>
    assert.rejects(run, { code: 'BAD_REQUEST' });
  await bad(payTeacher([a, a]));
  await bad(quote([a, a]));
  await bad(payTeacher([a, randomUUID()]));
  await bad(payTeacher([]));
  await bad(quote([]));
  await bad(
    api.teacherPayments.create({
      teacherId,
      classSessionIds: [a],
      date: facts.date,
      paymentMethod: 'CASH',
      value: '5',
    } as never),
  );
  assert.deepEqual(await payments(teacherId), []);
});

test('13a: a class paid to the teacher cannot change', async () => {
  const { api, facts, addRate, teach, studentsOf, payTeacher } = await base();
  const id = await teach('2', 4);
  await payTeacher([id]);
  const before = await api.classSessions.single({ id });
  const other = await base();
  const saved = { ...facts, id, hours: '2', students: studentsOf(4) };
  const locked = /pagada al profesor/;
  for (const change of [
    { hours: '3' },
    { students: studentsOf(3) },
    { teacherId: other.teacherId },
    { teacherRateId: await addRate('TEACHER', '700') },
    { date: new Date('2026-12-09T12:00:00Z') },
  ]) {
    const input = { ...saved, ...change };
    await assert.rejects(api.classSessions.update(input), locked);
    await assert.rejects(api.classSessions.preview(input), locked);
  }
  await assert.rejects(api.classSessions.delete({ id }), locked);
  assert.deepEqual(await api.classSessions.single({ id }), before);
});

test('13b: an undo frees the class for changes', async () => {
  const {
    api,
    students,
    account,
    teach,
    studentsOf,
    facts,
    payTeacher,
    unpaid,
  } = await base();
  const id = await teach('2', 4);
  await api.teacherPayments.undo(await payTeacher([id]));
  assert.deepEqual(await payments(facts.teacherId), []);
  await api.classSessions.update({
    ...facts,
    id,
    hours: '3',
    students: studentsOf(4),
  });
  assert.deepEqual(await unpaid(), [[id, '6000.00']]);
  assert.deepEqual(await account(students[0]!), [17, 0, 0]);
});

test('an undo frees only its own classes', async () => {
  const { api, teach, payTeacher } = await base();
  const a = await teach('1', 1);
  const b = await teach('1', 1);
  const first = await payTeacher([a]);
  await payTeacher([b]);
  await api.teacherPayments.undo(first);
  assert.equal((await api.classSessions.single({ id: a })).locked, false);
  assert.equal((await api.classSessions.single({ id: b })).locked, true);
});

test('an undo of a missing or an undone payment is refused', async () => {
  const { api, teach, payTeacher } = await base();
  await assert.rejects(
    api.teacherPayments.undo({ id: randomUUID() }),
    /El pago no existe/,
  );
  const payment = await payTeacher([await teach('1', 1)]);
  await api.teacherPayments.undo(payment);
  await assert.rejects(api.teacherPayments.undo(payment), /El pago no existe/);
});
