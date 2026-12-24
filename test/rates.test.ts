import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts } = await ledger(db);
const badRequest = { code: 'BAD_REQUEST' };
const missing = { message: /no existe/ };
const teacher = (rate: string, description = 'Tea') =>
  ({ type: 'TEACHER', description, rate }) as const;
const student = (rate: string, description = 'Stu') =>
  ({ type: 'STUDENT', description, rate }) as const;
const pack = (packHours: string, totalValue: string, description = 'Pack') => ({
  description,
  packHours,
  totalValue,
});

test('a teacher rate that a class uses becomes inactive', async () => {
  const { id } = await api.rates.createHourRate(teacher('300', 'Used'));
  await api.classSessions.create({
    ...facts,
    teacherRateId: id,
    hours: '1',
    students: [],
  });
  await api.rates.deleteHourRate({ id });
  assert.equal((await api.rates.hourRate({ id })).isActive, false);
  const active = await api.rates.hourRates({ type: 'TEACHER' });
  assert.ok(!active.some((row) => row.id === id));
});

test('rates that no class uses are deleted', async () => {
  for (const input of [teacher('300'), student('100')]) {
    const { id } = await api.rates.createHourRate(input);
    await api.rates.deleteHourRate({ id });
    await assert.rejects(api.rates.hourRate({ id }), missing);
  }
});

test('only student prices and packages accept 0', async () => {
  const free = await api.rates.createHourRate(student('0'));
  assert.equal((await api.rates.hourRate(free)).rate, '0.00');
  await api.rates.editHourRate({ id: free.id, ...student('0.0', 'Free') });
  const { id } = await api.rates.createHourPackage(pack('5', '0'));
  assert.equal((await api.rates.hourPackage({ id })).totalValue, '0.00');
  await api.rates.editHourPackage({ id, ...pack('5', '0.00') });
  const created = await api.rates.createHourRate(teacher('300'));
  await assert.rejects(api.rates.createHourRate(teacher('0')), badRequest);
  await assert.rejects(
    api.rates.editHourRate({ id: created.id, ...teacher('0') }),
    badRequest,
  );
});

test('the inputs of a rate and a package have limits', async () => {
  for (const value of ['-1', '1.005', 'NaN', '1,5']) {
    for (const input of [teacher(value), student(value)])
      await assert.rejects(api.rates.createHourRate(input), badRequest);
    await assert.rejects(
      api.rates.createHourPackage(pack('5', value)),
      badRequest,
    );
  }
  for (const packHours of ['0', '1.005'])
    await assert.rejects(
      api.rates.createHourPackage(pack(packHours, '10')),
      badRequest,
    );
  await assert.rejects(
    api.rates.createHourRate(teacher('300', ' ')),
    badRequest,
  );
  await assert.rejects(
    api.rates.createHourPackage(pack('5', '10', ' ')),
    badRequest,
  );
  await assert.rejects(
    // @ts-expect-error an extra field
    api.rates.createHourRate({ ...teacher('300'), isActive: false }),
    badRequest,
  );
  await assert.rejects(
    // @ts-expect-error an extra field
    api.rates.createHourPackage({ ...pack('5', '10'), id: facts.teacherId }),
    badRequest,
  );
});

test('hourRates gives the active rates of one type in order', async () => {
  const b = await api.rates.createHourRate(student('100', 'Ord b'));
  await api.rates.createHourRate(teacher('200', 'Ord x'));
  const a = await api.rates.createHourRate(student('100', 'Ord a'));
  const rows = await api.rates.hourRates({ type: 'STUDENT' });
  const ordered = rows.filter((row) => row.description.startsWith('Ord'));
  assert.deepEqual(ordered, [
    { id: a.id, description: 'Ord a', rate: '100.00' },
    { id: b.id, description: 'Ord b', rate: '100.00' },
  ]);
});

test('editHourRate changes one type only', async () => {
  const { id } = await api.rates.createHourRate(teacher('300', 'Before'));
  await api.rates.editHourRate({ id, ...teacher('350', 'After') });
  const row = await api.rates.hourRate({ id });
  assert.deepEqual(
    [row.type, row.description, row.rate, row.isActive],
    ['TEACHER', 'After', '350.00', true],
  );
  await assert.rejects(
    api.rates.editHourRate({ id, ...student('1', 'Other') }),
    missing,
  );
  assert.deepEqual(await api.rates.hourRate({ id }), row);
});

test('packages are created, edited, listed and deleted', async () => {
  const b = await api.rates.createHourPackage(pack('10', '900', 'Pkg b'));
  const a = await api.rates.createHourPackage(pack('5', '500', 'Pkg a'));
  await api.rates.editHourPackage({
    id: b.id,
    ...pack('12', '1000.5', 'Pkg c'),
  });
  const rows = (await api.rates.hourPackages()).filter((row) =>
    row.description.startsWith('Pkg'),
  );
  assert.deepEqual(rows, [
    { id: a.id, description: 'Pkg a', packHours: '5.00', totalValue: '500.00' },
    {
      id: b.id,
      description: 'Pkg c',
      packHours: '12.00',
      totalValue: '1000.50',
    },
  ]);
  assert.deepEqual(await api.rates.hourPackage(a), rows[0]);
  await api.rates.deleteHourPackage(a);
  await assert.rejects(api.rates.hourPackage(a), /no existe/);
});

test('an unknown id is refused', async () => {
  const id = crypto.randomUUID();
  for (const call of [
    () => api.rates.hourRate({ id }),
    () => api.rates.editHourRate({ id, ...student('1') }),
    () => api.rates.deleteHourRate({ id }),
    () => api.rates.hourPackage({ id }),
    () => api.rates.editHourPackage({ id, ...pack('1', '1') }),
    () => api.rates.deleteHourPackage({ id }),
  ])
    await assert.rejects(call(), missing);
});
