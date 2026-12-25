import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addRate, addStudent, pay, attend, account } =
  await ledger(db);

const count = async (table: 'class_session' | 'payment' | 'student_debt') =>
  (await db.selectFrom(table).select('id').execute()).length;
const badInput = { code: 'BAD_REQUEST', message: /invalid|unrecognized/i };

test('3c: a payment of 2 h for $0 adds 2 h', async () => {
  const ana = await addStudent('2');
  assert.deepEqual(await account(ana), [2, 0, 0]);
});

for (const hours of ['0', '0.00', '-1', '1.005', 'NaN', '1e3', '1000000', ''])
  test(`a payment of "${hours}" h is refused`, async () => {
    const ana = await addStudent('3');
    const hourRateId = await addRate('STUDENT', '1000');
    await assert.rejects(pay(ana, { hourRateId, hours }), badInput);
    assert.deepEqual(await account(ana), [3, 0, 0]);
  });

test('a payment with a field that sets the value is refused', async () => {
  const ana = await addStudent();
  const hourRateId = await addRate('STUDENT', '1000');
  const input = {
    studentId: ana,
    date: new Date(),
    paymentMethod: 'CASH' as const,
    purchase: { hourRateId, hours: '1' },
  };
  await assert.rejects(
    api.payments.create({ ...input, value: '1' } as typeof input),
    badInput,
  );
  assert.deepEqual(await account(ana), [0, 0, 0]);
});

test('R1 and R2: hours times rate rounds half up', async () => {
  for (const [hours, rate, value, quoted] of [
    ['1.25', '1000.33', '1250.41', '1.25'],
    ['0.5', '0.01', '0.01', '0.50'],
  ] as const) {
    const purchase = { hourRateId: await addRate('STUDENT', rate), hours };
    assert.deepEqual(await api.payments.quote(purchase), {
      hours: quoted,
      value,
    });
    const { id } = await pay(await addStudent(), purchase);
    const saved = await db
      .selectFrom('payment')
      .select('value')
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    assert.equal(saved.value, value);
  }
});

test('R3: each debt rounds before the sum', async () => {
  const ana = await addStudent();
  await attend(ana, '0.5', '0.01');
  await attend(ana, '0.5', '0.01');
  assert.deepEqual(await account(ana), [0, 1, 0.02]);
});

test('4a: a package adds its hours at its price', async () => {
  const pack = await db
    .insertInto('hour_package')
    .values({ description: 'pack', pack_hours: '10', total_value: '8000' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const purchase = { hourPackageId: pack.id };
  const price = { hours: '10.00', value: '8000.00' };
  assert.deepEqual(await api.payments.quote(purchase), price);
  const ana = await addStudent('1');
  const { id } = await pay(ana, purchase);
  assert.deepEqual(await account(ana), [11, 0, 0]);
  const saved = await db
    .selectFrom('payment')
    .select(['hours', 'value'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
  assert.deepEqual(saved, price);
});

test('4b: a payment is refused while the student has a debt', async () => {
  const ana = await addStudent();
  await attend(ana, '2', '1000');
  const purchase = { hourRateId: await addRate('STUDENT', '800'), hours: '10' };
  const before = await count('payment');
  await assert.rejects(pay(ana, purchase), /tiene una deuda/);
  assert.equal(await count('payment'), before);
  assert.deepEqual(await account(ana), [0, 2, 2000]);
});

test('a rate of the other type is refused', async () => {
  const ana = await addStudent();
  const hourRateId = await addRate('TEACHER', '500');
  await assert.rejects(pay(ana, { hourRateId, hours: '1' }), /precio por hora/);
});

test('an inactive rate is refused', async () => {
  const ana = await addStudent();
  const hourRateId = await addRate('STUDENT', '500');
  await db
    .updateTable('hour_rate')
    .set({ is_active: false })
    .where('id', '=', hourRateId)
    .execute();
  await assert.rejects(pay(ana, { hourRateId, hours: '1' }), /precio por hora/);
});

test('a student that does not exist is refused', async () => {
  const hourRateId = await addRate('STUDENT', '500');
  await assert.rejects(
    pay(crypto.randomUUID(), { hourRateId, hours: '1' }),
    /no existe/,
  );
});

test('1a: a field that sets the balance is refused', async () => {
  const ana = await addStudent('3');
  const input = {
    ...facts,
    hours: '5',
    students: [{ studentId: ana, rate: '1000' }],
  };
  await assert.rejects(
    api.classSessions.create({ ...input, balance: '100' } as typeof input),
    badInput,
  );
  const student = { studentId: ana, rate: '1000', balance: '100' };
  await assert.rejects(
    api.classSessions.create({ ...input, students: [student] }),
    badInput,
  );
  assert.deepEqual(await account(ana), [3, 0, 0]);
});

test('2a and 5a: hours above the balance become a debt', async () => {
  const ana = await addStudent('3');
  await attend(ana, '5', '1000');
  assert.deepEqual(await account(ana), [0, 2, 2000]);
});

test('3a: a class of 1.5 h is accepted', async () => {
  const ana = await addStudent('2');
  await attend(ana, '1.5');
  assert.deepEqual(await account(ana), [0.5, 0, 0]);
});

for (const hours of ['0', '0.00', '-1', '1.005', 'NaN', '1e3', '1000000', ''])
  test(`3b and 3d: a class of "${hours}" h is refused`, async () => {
    const ana = await addStudent('3');
    await assert.rejects(attend(ana, hours, '1000'), badInput);
    assert.deepEqual(await account(ana), [3, 0, 0]);
  });

for (const rate of ['0', '1.005'])
  test(`3b: a debt rate of "${rate}" is refused`, async () => {
    const ana = await addStudent();
    await assert.rejects(attend(ana, '1', rate), badInput);
  });

test('each student gets the debt at their own rate', async () => {
  const [first, second] = [await addStudent(), await addStudent()].sort();
  const students = [
    { studentId: second!, rate: '1000' },
    { studentId: first!, rate: '1500' },
  ];
  await api.classSessions.create({ ...facts, hours: '2', students });
  assert.deepEqual(await account(second!), [0, 2, 2000]);
  assert.deepEqual(await account(first!), [0, 2, 3000]);
});

test('5b: a class that the balance covers makes no debt', async () => {
  const ana = await addStudent('5');
  await attend(ana, '5');
  assert.deepEqual(await account(ana), [0, 0, 0]);
});

test('5c: a debt with no rate is refused, and nothing is written', async () => {
  const ana = await addStudent('3');
  const juan = await addStudent(undefined, 'Juan');
  const before = [await count('class_session'), await count('student_debt')];
  const input = {
    ...facts,
    hours: '5',
    students: [{ studentId: juan, rate: '1000' }, { studentId: ana }],
  };
  await assert.rejects(api.classSessions.create(input), {
    message: 'Falta el precio de la deuda de: Lopez Ana.',
  });
  assert.deepEqual(
    [await count('class_session'), await count('student_debt')],
    before,
  );
  assert.deepEqual(await account(ana), [3, 0, 0]);
  assert.deepEqual(await account(juan), [0, 0, 0]);
});

test('5d: a class of next month charges at save', async () => {
  const ana = await addStudent('3');
  await api.classSessions.create({
    ...facts,
    date: new Date(Date.now() + 31 * 24 * 60 * 60 * 1000),
    hours: '5',
    students: [{ studentId: ana, rate: '1000' }],
  });
  assert.deepEqual(await account(ana), [0, 2, 2000]);
});

test('preview names who needs a rate, and writes nothing', async () => {
  const ana = await addStudent('3');
  const juan = await addStudent('5', 'Juan');
  const before = await count('class_session');
  const students = [{ studentId: ana }, { studentId: juan }];
  const input = { ...facts, hours: '5', students };
  assert.deepEqual(await api.classSessions.preview(input), [
    { studentId: ana, name: 'Ana', lastName: 'Lopez', hours: '2.00' },
  ]);
  assert.equal(await count('class_session'), before);
  assert.deepEqual(await account(juan), [5, 0, 0]);
});

test('a class copies the rate of the teacher', async () => {
  const { id } = await api.classSessions.create({
    ...facts,
    hours: '1',
    students: [],
  });
  const saved = await db
    .selectFrom('class_session')
    .select('teacher_rate')
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
  assert.equal(saved.teacher_rate, '500.00');
});

test('a student rate as teacher rate is refused', async () => {
  const teacherRateId = await addRate('STUDENT', '500');
  await assert.rejects(
    api.classSessions.create({
      ...facts,
      teacherRateId,
      hours: '1',
      students: [],
    }),
    /precio del profesor/,
  );
});

test('an inactive teacher rate is refused', async () => {
  const teacherRateId = await addRate('TEACHER', '500');
  await db
    .updateTable('hour_rate')
    .set({ is_active: false })
    .where('id', '=', teacherRateId)
    .execute();
  await assert.rejects(
    api.classSessions.create({
      ...facts,
      teacherRateId,
      hours: '1',
      students: [],
    }),
    /precio del profesor/,
  );
});

test('a repeated student is refused', async () => {
  const ana = await addStudent('3');
  const twice = [{ studentId: ana }, { studentId: ana }];
  await assert.rejects(
    api.classSessions.create({ ...facts, hours: '1', students: twice }),
    /repetido/,
  );
});

test('an inactive student is refused', async () => {
  const ana = await addStudent('3');
  await db
    .updateTable('student')
    .set({ is_active: false })
    .where('id', '=', ana)
    .execute();
  await assert.rejects(attend(ana, '1'), /alumno inactivo/);
});

test('an inactive teacher is refused', async () => {
  const { id: teacherId } = await db
    .insertInto('teacher')
    .values({ name: 'Eva', last_name: 'Paz', is_active: false })
    .returning('id')
    .executeTakeFirstOrThrow();
  await assert.rejects(
    api.classSessions.create({ ...facts, teacherId, hours: '1', students: [] }),
    /profesor no existe/,
  );
});
