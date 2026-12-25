import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { instant, isoDay } from '../src/format.ts';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent, payDebt, teach } = await ledger(db);
const teacherId = facts.teacherId;

const badRequest = { code: 'BAD_REQUEST' };
const dayLength = 86_400_000;
const payTeacher = (id: string) =>
  api.teacherPayments.create({
    teacherId,
    classSessionIds: [id],
    date: facts.date,
    paymentMethod: 'CASH',
  });
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

/** Inserts 16 classes of one date, with fixed ids, in a mixed order. */
async function insertSixteen(date: Date) {
  const sixteen = [];
  for (let n = 0; n < 16; n++) {
    const id = `00000000-0000-4000-8000-0000000000${10 + ((n * 7) % 16)}`;
    await db
      .insertInto('class_session')
      .values({
        id,
        date,
        hours: '1',
        teacher_id: teacherId,
        teacher_rate_id: facts.teacherRateId,
        teacher_rate: '500',
      })
      .execute();
    sixteen.push(id);
  }
  return sixteen.sort();
}

test('a class over midnight is in both days, and one that touches a day is not', async () => {
  const over = await teach(teacherId, instant('2026-03-10', '23:00'), '2', []);
  const late = await teach(teacherId, instant('2026-03-11', '00:00'), '1', []);
  const early = await teach(teacherId, instant('2026-03-10', '21:00'), '3', []);
  const range = async (from: string, to: string) =>
    ids(
      await api.classSessions.range({
        from: instant(from),
        to: instant(to),
      }),
    );
  assert.deepEqual(await range('2026-03-10', '2026-03-11'), [early, over]);
  assert.deepEqual(await range('2026-03-11', '2026-03-12'), [over, late]);
});

test('range sorts a tie by id', async () => {
  const date = instant('2026-03-20', '10:00');
  const tie = await insertSixteen(date);
  const rows = await api.classSessions.range({
    from: instant('2026-03-20', '00:00'),
    to: instant('2026-03-21', '00:00'),
  });
  assert.deepEqual(ids(rows), tie);
});

test('each filter narrows range and list', async () => {
  await db.deleteFrom('class_session').execute();
  const other = (await api.teachers.create({ name: 'Eli', lastName: 'Mora' }))
    .id;
  const ana = await addStudent('9');
  const juan = await addStudent('9', 'Juan', 'Perez');
  const first = await teach(teacherId, instant('2026-04-02', '10:00'), '1', [
    ana,
    juan,
  ]);
  const second = await teach(other, instant('2026-04-03', '10:00'), '1', [
    juan,
  ]);
  const third = await teach(teacherId, instant('2026-04-04', '10:00'), '1', [
    ana,
  ]);
  await payTeacher(third);
  const window = {
    from: instant('2026-04-01', '00:00'),
    to: instant('2026-05-01', '00:00'),
  };
  const found = async (filter: object, expected: string[]) => {
    const [range, list] = await Promise.all([
      api.classSessions.range({ ...window, ...filter }),
      api.classSessions.list({ until: window.to, ...filter }),
    ]);
    assert.deepEqual(ids(range), expected, JSON.stringify(filter));
    assert.deepEqual(ids(list.classSessions), expected.toReversed());
    return range;
  };
  await found({}, [first, second, third]);
  await found({ teacherId }, [first, third]);
  await found({ teacherId: other }, [second]);
  await found({ studentId: ana }, [first, third]);
  await found({ paid: true }, [third]);
  await found({ paid: false }, [first, second]);
  await found({ teacherId, paid: false }, [first]);
  await found({ studentId: juan, paid: false }, [first, second]);
  const [row] = await found({ studentId: juan, teacherId }, [first]);
  assert.deepEqual(
    row!.students.map((student) => student.id),
    [ana, juan],
  );
});

test('a row has the unpaid debt of each student, by surname', async () => {
  const covered = await addStudent('5', 'Luz', 'Brito');
  const owes = await addStudent(undefined, 'Eva', 'Álvarez');
  const date = instant('2026-05-05', '10:00');
  const id = await teach(teacherId, date, '1', [covered, owes]);
  const window = {
    from: instant('2026-05-05', '00:00'),
    to: instant('2026-05-06', '00:00'),
  };
  const row = (debtHours: string, debtAmount: string) => ({
    id,
    date,
    hours: '1.00',
    teacherId,
    teacherName: 'Bo',
    teacherLastName: 'Diaz',
    locked: false,
    students: [
      { id: owes, name: 'Eva', lastName: 'Álvarez', debtHours, debtAmount },
      {
        id: covered,
        name: 'Luz',
        lastName: 'Brito',
        debtHours: '0.00',
        debtAmount: '0.00',
      },
    ],
  });
  assert.deepEqual(await api.classSessions.range(window), [
    row('1.00', '100.00'),
  ]);
  await payDebt(owes);
  assert.deepEqual(await api.classSessions.range(window), [
    row('0.00', '0.00'),
  ]);
});

test('range refuses an unknown field and list accepts the direction', async () => {
  const from = new Date();
  const input = { from, to: from, extra: 1 };
  await assert.rejects(api.classSessions.range(input), badRequest);
  await api.classSessions.list({ direction: 'forward' } as object);
});

test('list pages the classes, newest first, up to the end day', async () => {
  await db.deleteFrom('class_session').execute();
  assert.deepEqual(await api.classSessions.list({}), {
    classSessions: [],
    nextCursor: null,
  });
  const same = instant('2026-06-10', '12:00');
  const older = await teach(teacherId, instant('2026-06-01', '12:00'), '1', []);
  const newest = (await insertSixteen(same)).reverse();
  const first = await api.classSessions.list({});
  const second = await api.classSessions.list({ cursor: 2 });
  const firstIds = ids(first.classSessions);
  assert.deepEqual(firstIds, newest.slice(0, 15));
  assert.equal(first.nextCursor, 2);
  assert.equal(second.classSessions.length, 2);
  assert.equal(second.classSessions[1]!.id, older);
  assert.equal(second.classSessions[0]!.id, newest[15]);
  assert.equal(second.nextCursor, null);

  const until = await api.classSessions.list({ until: same });
  assert.deepEqual(ids(until.classSessions), [older]);
  const later = new Date(same.getTime() + 1);
  assert.equal((await api.classSessions.list({ until: later })).nextCursor, 2);
});

test('detail has the rate of the class and the date of its payment', async () => {
  const student = await addStudent('1');
  const date = instant('2026-07-07', '10:00');
  const rateId = await addRate('TEACHER', '700');
  const id = await teach(teacherId, date, '1', [student], '100', rateId);
  const expected = {
    id,
    date,
    hours: '1.00',
    teacherId,
    teacherName: 'Bo',
    teacherLastName: 'Diaz',
    locked: false,
    students: [
      {
        id: student,
        name: 'Ana',
        lastName: 'Lopez',
        debtHours: '0.00',
        debtAmount: '0.00',
      },
    ],
    teacherRateId: rateId,
    teacherRateDescription: 'rate',
    teacherRate: '700.00',
    paidOn: null,
  };
  assert.deepEqual(await api.classSessions.detail({ id }), expected);
  await payTeacher(id);
  await db
    .updateTable('hour_rate')
    .set({ rate: '900' })
    .where('id', '=', rateId)
    .execute();
  assert.deepEqual(await api.classSessions.detail({ id }), {
    ...expected,
    locked: true,
    paidOn: facts.date,
  });
  await assert.rejects(api.classSessions.detail({ id: crypto.randomUUID() }), {
    message: /La clase no existe/,
  });
});

test('nextDay is the first day after today with a class, in Argentine time', async () => {
  await db.deleteFrom('class_session').execute();
  assert.equal(await api.classSessions.nextDay(), null);
  const today = isoDay();
  const at = (days: number, time: string) =>
    new Date(instant(today, time).getTime() + days * dayLength);
  await teach(teacherId, at(0, '23:59'), '1', []);
  assert.equal(await api.classSessions.nextDay(), null);
  const first = at(1, '00:00');
  await teach(teacherId, at(1, '23:59'), '1', []);
  await teach(teacherId, first, '1', []);
  await teach(teacherId, at(2, '12:00'), '1', []);
  assert.deepEqual(await api.classSessions.nextDay(), {
    firstClass: first,
    classCount: 2,
  });
});
