import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { testDb } from './db.ts';
import { ledger } from './ledger-fixtures.ts';

const db = await testDb();
after(() => db.destroy());
const { api, facts, addStudent, attend, account } = await ledger(db);
const missing = { message: /La clase no existe/ };

test('7e: deleting a class gives its hours back', async () => {
  const ana = await addStudent('3');
  const { id } = await attend(ana, '5', '1000');
  assert.deepEqual(await account(ana), [0, 2, 2000]);
  await api.classSessions.delete({ id });
  assert.deepEqual(await account(ana), [3, 0, 0]);
  await assert.rejects(api.classSessions.detail({ id }), missing);
});

test('8a: deleting a class leaves the debts of other classes', async () => {
  const ana = await addStudent();
  const juan = await addStudent('1', 'Juan');
  await attend(ana, '1', '1500');
  const students = [
    { studentId: ana, rate: '1000' },
    { studentId: juan, rate: '1000' },
  ];
  const { id } = await api.classSessions.create({
    ...facts,
    hours: '2',
    students,
  });
  assert.deepEqual(await account(ana), [0, 3, 3500]);
  assert.deepEqual(await account(juan), [0, 1, 1000]);
  await api.classSessions.delete({ id });
  assert.deepEqual(await account(ana), [0, 1, 1500]);
  assert.deepEqual(await account(juan), [1, 0, 0]);
});

test('a class that does not exist is refused', async () => {
  const id = crypto.randomUUID();
  await assert.rejects(api.classSessions.delete({ id }), missing);
  await assert.rejects(api.classSessions.detail({ id }), missing);
});
