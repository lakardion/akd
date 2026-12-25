import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent, attend, teach } = await ledger(db);
const priceId = await addRate('STUDENT', '50');
const payAt = async (
  date: string,
  hours: string,
  name?: string,
  lastName?: string,
) => {
  const studentId = await addStudent(undefined, name, lastName);
  const payment = await api.payments.create({
    studentId,
    date: new Date(date),
    paymentMethod: 'CASH',
    purchase: { hourRateId: priceId, hours },
  });
  return { ...payment, studentId };
};
/** A student with unpaid hours, who owes `hours` at `rate`. */
const addDebtor = async (lastName: string, hours: string, rate = '1000') => {
  const id = await addStudent(undefined, 'Deb', lastName);
  await attend(id, hours, rate);
  return id;
};
const debtors = async (ids: string[]) =>
  (await api.analytics.debtors()).filter((row) => ids.includes(row.id));

test('revenue sums the payments of a month in Argentine time', async () => {
  await payAt('2027-01-01T02:30:00Z', '2');
  await payAt('2027-01-01T03:00:00Z', '3');
  assert.deepEqual(await api.analytics.revenue({ month: '2026-12' }), {
    value: '100.00',
    hours: '2.00',
  });
  assert.deepEqual(await api.analytics.revenue({ month: '2027-01' }), {
    value: '150.00',
    hours: '3.00',
  });
});

test('revenue of a month with no payment is zero', async () => {
  assert.deepEqual(await api.analytics.revenue({ month: '2027-06' }), {
    value: '0.00',
    hours: '0.00',
  });
});

test('revenue counts the payment of a debt', async () => {
  const studentId = await addDebtor('Rev', '2');
  const date = new Date('2027-03-10T15:00:00Z');
  await api.payments.payDebtTotal({ studentId, date, paymentMethod: 'CASH' });
  assert.deepEqual(await api.analytics.revenue({ month: '2027-03' }), {
    value: '2000.00',
    hours: '2.00',
  });
});

test('revenue refuses a month that is not yyyy-MM', async () => {
  await assert.rejects(api.analytics.revenue({ month: '2027-1' }), {
    code: 'BAD_REQUEST',
  });
});

test('debtors keeps the debt of a deleted student', async () => {
  const id = await addDebtor('Gone', '2');
  await api.students.delete({ id });
  assert.equal((await api.students.single({ id })).isActive, false);
  assert.deepEqual(await debtors([id]), [
    { id, name: 'Deb', lastName: 'Gone', debtAmount: '2000.00' },
  ]);
});

test('debtors lists the students who owe hours, by last name', async () => {
  const tiny = await addDebtor('Mid', '0.01', '0.01');
  const last = await addDebtor('Zzz', '1');
  const first = await addDebtor('Aaa', '1');
  const paid = await addDebtor('Paid', '1');
  await api.payments.payDebtTotal({
    studentId: paid,
    date: new Date('2027-04-10T15:00:00Z'),
    paymentMethod: 'CASH',
  });
  const none = await addStudent();
  const rows = await debtors([tiny, last, first, paid, none]);
  assert.deepEqual(
    rows.map((row) => [row.id, row.debtAmount]),
    [
      [first, '1000.00'],
      [tiny, '0.00'],
      [last, '1000.00'],
    ],
  );
});

test('upcomingClasses gives the future classes, soonest first', async () => {
  const hour = 3_600_000;
  const now = Date.now();
  const make = async (date: Date, hours: string, count: number) => {
    const students = [];
    for (let i = 0; i < count; i++)
      students.push({ studentId: await addStudent(), rate: '10' });
    return (await api.classSessions.create({ ...facts, date, hours, students }))
      .id;
  };
  const past = await make(new Date(now - 60_000), '1', 1);
  const later = await make(new Date(now + 2 * hour), '2', 2);
  const soon = await make(new Date(now + hour), '1', 0);
  const rows = await api.analytics.upcomingClasses();
  const own = rows.filter((row) => [past, later, soon].includes(row.id));
  const teacher = { teacherName: 'Bo', teacherLastName: 'Diaz' };
  assert.deepEqual(own, [
    {
      id: soon,
      date: new Date(now + hour),
      hours: '1.00',
      ...teacher,
      studentCount: 0,
    },
    {
      id: later,
      date: new Date(now + 2 * hour),
      hours: '2.00',
      ...teacher,
      studentCount: 2,
    },
  ]);
});

/** A pago of `classes` classes, to a new teacher. */
const pago = async (
  date: string,
  name = 'Bo',
  lastName = 'Diaz',
  classes = 1,
) => {
  const { id: teacherId } = await api.teachers.create({ name, lastName });
  const classSessionIds = [];
  for (let n = 0; n < classes; n++)
    classSessionIds.push(
      await teach(teacherId, new Date('2026-11-01T15:00:00Z'), '1', [
        await addStudent(),
      ]),
    );
  const payment = await api.teacherPayments.create({
    teacherId,
    classSessionIds,
    date: new Date(date),
    paymentMethod: 'CASH',
  });
  return { ...payment, teacherId };
};
const movements = async (month: string) =>
  (await api.analytics.movements({ month })).map((row) => row.id);

test('movements are the payments of a month in Argentine time', async () => {
  const inCobro = await payAt('2028-03-01T03:00:00Z', '1');
  await payAt('2028-04-01T03:00:00Z', '1');
  await payAt('2028-03-01T02:59:59Z', '1');
  const inPago = await pago('2028-03-01T03:00:00Z');
  await pago('2028-04-01T03:00:00Z');
  await pago('2028-03-01T02:59:59Z');
  assert.deepEqual(await movements('2028-03'), [inCobro.id, inPago.id]);
});

test('movements have the columns of a cobro and of a pago', async () => {
  const bought = await payAt('2028-07-03T15:00:00Z', '2', 'Eva', 'Gil');
  const studentId = await addDebtor('Gil', '2');
  const debt = await api.payments.payDebtTotal({
    studentId,
    date: new Date('2028-07-02T15:00:00Z'),
    paymentMethod: 'CASH',
  });
  const paid = await pago('2028-07-01T15:00:00Z', 'Ivo', 'Paz', 2);
  const rows = await api.analytics.movements({ month: '2028-07' });
  assert.deepEqual(rows, [
    {
      type: 'in',
      id: bought.id,
      date: new Date('2028-07-03T15:00:00Z'),
      value: '100.00',
      paymentMethod: 'CASH',
      personId: bought.studentId,
      name: 'Eva',
      lastName: 'Gil',
      hours: '2.00',
      isDebtPayment: false,
    },
    {
      type: 'in',
      id: debt.id,
      date: new Date('2028-07-02T15:00:00Z'),
      value: '2000.00',
      paymentMethod: 'CASH',
      personId: studentId,
      name: 'Deb',
      lastName: 'Gil',
      hours: '2.00',
      isDebtPayment: true,
    },
    {
      type: 'out',
      id: paid.id,
      date: new Date('2028-07-01T15:00:00Z'),
      value: '1000.00',
      paymentMethod: 'CASH',
      personId: paid.teacherId,
      name: 'Ivo',
      lastName: 'Paz',
      classCount: 2,
    },
  ]);
  const cobros = rows
    .filter((row) => row.type === 'in')
    .reduce((sum, row) => sum + Number(row.value), 0);
  const revenue = await api.analytics.revenue({ month: '2028-07' });
  assert.equal(cobros, Number(revenue.value));
});

test('movements go newest first, then cobros, then by surname', async () => {
  const at = '2028-05-10T15:00:00Z';
  const zuno = await pago(at, 'Al', 'Zuno');
  const zeta = await payAt(at, '1', 'Al', 'Zeta');
  const alvarez = await payAt(at, '1', 'Al', 'Álvarez');
  const bravo = await payAt(at, '1', 'Al', 'Bravo');
  const abad = await pago(at, 'Al', 'Abad');
  const later = await pago('2028-05-11T15:00:00Z', 'Al', 'Zeta');
  assert.deepEqual(await movements('2028-05'), [
    later.id,
    alvarez.id,
    bravo.id,
    zeta.id,
    abad.id,
    zuno.id,
  ]);
});

test('movements keep the payments of inactive people', async () => {
  const bought = await payAt('2028-10-10T15:00:00Z', '1');
  const paid = await pago('2028-10-10T15:00:00Z');
  await api.students.active({ id: bought.studentId, isActive: false });
  await api.teachers.active({ id: paid.teacherId, isActive: false });
  assert.deepEqual(await movements('2028-10'), [bought.id, paid.id]);
});

test('movements drop a payment that is undone', async () => {
  const bought = await payAt('2028-09-10T15:00:00Z', '1');
  const paid = await pago('2028-09-10T15:00:00Z');
  assert.equal((await movements('2028-09')).length, 2);
  await api.payments.undo({ id: bought.id });
  await api.teacherPayments.undo({ id: paid.id });
  assert.deepEqual(await movements('2028-09'), []);
});

test('movements refuse a month that is not yyyy-MM', async () => {
  await assert.rejects(api.analytics.movements({ month: '2028-7' }), {
    code: 'BAD_REQUEST',
  });
});
