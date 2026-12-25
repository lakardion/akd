import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ClassFormSource } from '../src/components/use-class-form.ts';

/** The module is loaded in Tokyo, so a read in the zone of the computer shows up. */
process.env.TZ = 'Asia/Tokyo';
const { classFacts, startValues } =
  await import('../src/components/use-class-form.ts');

const ana = { id: 'student-1', name: 'Ana', lastName: 'Paz' };
const bo = { id: 'teacher-1', name: 'Bo', lastName: 'Diaz' };
const from = (date: string) =>
  ({
    id: 'class-1',
    date: new Date(date),
    hours: '1.50',
    teacherId: bo.id,
    teacherName: bo.name,
    teacherLastName: bo.lastName,
    teacherRateId: 'rate-1',
    teacherRateDescription: 'Base',
    teacherRate: '500.00',
    locked: false,
    paidOn: null,
    students: [{ ...ana, debtHours: '0.00', debtAmount: '0.00' }],
  }) satisfies Extract<ClassFormSource, { from: unknown }>['from'];

test('a new form starts at 08:00 of the day in Argentina', (t) => {
  t.mock.timers.enable({
    apis: ['Date'],
    now: new Date('2026-12-24T02:30:00Z'),
  });
  const values = startValues({ type: 'new', student: ana, teacher: bo });
  assert.equal(values.day, '2026-12-23');
  assert.equal(values.time, '08:00');
  assert.deepEqual(values.teacher, bo);
  assert.deepEqual(values.students, [ana]);
  assert.deepEqual(
    classFacts.parse({ ...values, teacherRateId: 'rate-1', hours: '1,5' }),
    {
      date: new Date('2026-12-23T11:00:00Z'),
      teacherId: bo.id,
      teacherRateId: 'rate-1',
      hours: '1.5',
      students: [{ studentId: ana.id }],
    },
  );
});

test('a new form has no person by default', () => {
  const values = startValues({ type: 'new' });
  assert.equal(values.teacher, null);
  assert.deepEqual(values.students, []);
});

test('a new form starts at the day and the hour of a slot', () => {
  const values = startValues({
    type: 'new',
    day: '2099-03-05',
    time: '18:30',
  });
  assert.equal(values.day, '2099-03-05');
  assert.equal(values.time, '18:30');
  assert.deepEqual(
    classFacts.parse({ ...values, teacher: bo, teacherRateId: 'r', hours: '1' })
      .date,
    new Date('2099-03-05T21:30:00Z'),
  );
});

test('an edit starts with the day and the hour in Argentina', () => {
  const saved = from('2026-12-24T02:30:00Z');
  const values = startValues({ type: 'edit', from: saved });
  assert.equal(values.day, '2026-12-23');
  assert.equal(values.time, '23:30');
  assert.deepEqual(classFacts.parse(values), {
    date: saved.date,
    teacherId: bo.id,
    teacherRateId: 'rate-1',
    hours: '1.5',
    students: [{ studentId: ana.id }],
  });
  assert.equal(values.hours, '1,5');
});

test('a copy starts one week later, with the same teacher, price and students', () => {
  const values = startValues({
    type: 'copy',
    from: from('2026-12-24T02:30:00Z'),
  });
  assert.equal(values.day, '2026-12-30');
  assert.equal(values.time, '23:30');
  assert.deepEqual(values.teacher, bo);
  assert.equal(values.teacherRateId, 'rate-1');
  assert.equal(values.students.length, 1);
  assert.equal(
    startValues({ type: 'copy', from: from('2026-12-28T12:00:00Z') }).day,
    '2027-01-04',
  );
});

test('with no day or no teacher the facts are refused', () => {
  const values = startValues({
    type: 'edit',
    from: from('2026-12-24T12:00:00Z'),
  });
  assert.equal(classFacts.safeParse({ ...values, day: '' }).success, false);
  assert.equal(
    classFacts.safeParse({ ...values, teacher: null }).success,
    false,
  );
});

test('an empty new form is refused with a text for each field', () => {
  const values = {
    ...startValues({ type: 'new' }),
    day: '',
    time: '',
  };
  const result = classFacts.safeParse(values);
  assert.ok(!result.success);
  const texts = Object.fromEntries(
    result.error.issues.map((issue) => [issue.path[0], issue.message]),
  );
  assert.deepEqual(texts, {
    day: 'Elegí una fecha.',
    time: 'Escribí la hora.',
    teacher: 'Elegí un profesor.',
    teacherRateId: 'Elegí un precio.',
    hours: 'Escribí la duración.',
  });
});
