import assert from 'node:assert/strict';
import { test } from 'node:test';

/** The module is loaded in Tokyo, so a formatter with no zone shows up. */
process.env.TZ = 'Asia/Tokyo';
const { instant, isoDay } = await import('../src/format.ts');
const schedule = await import('../src/schedule.ts');

const at = (time: string, hours: string, day = '2026-12-24') => ({
  date: instant(day, time),
  hours,
});

test('stack puts classes that overlap under each other', () => {
  const tops = (boxes: [number, number, number?][]) =>
    schedule
      .stack(
        boxes.map(([from, to, height = 10]) => ({ from, to, height })),
        2,
      )
      .map(({ top }) => top);
  assert.deepEqual(
    tops([
      [0, 2],
      [0, 10],
      [11, 12],
    ]),
    [0, 12, 0],
  );
  const between: [number, number, number?][] = [
    [0, 10],
    [0, 3],
    [1, 10],
  ];
  assert.deepEqual(tops([...between, [4, 6]]), [0, 12, 24, 12]);
  assert.deepEqual(tops([...between, [4, 6, 11]]), [0, 12, 24, 36]);
  assert.deepEqual(
    tops([
      [3, 4, 30],
      [3, 6, 30],
      [4, 6, 20],
      [4, 5, 10],
    ]),
    [0, 32, 0, 64],
  );
  assert.deepEqual(
    tops([
      [0, 2],
      [2, 4],
    ]),
    [0, 0],
  );
});

test('axisOf shows 8 to 22 and widens for a class outside them', () => {
  assert.deepEqual(schedule.axisOf([]), { from: 8, to: 22 });
  assert.deepEqual(schedule.axisOf([at('07:00', '1')]), { from: 7, to: 22 });
  assert.deepEqual(schedule.axisOf([at('07:30', '1')]), { from: 7, to: 22 });
  assert.deepEqual(schedule.axisOf([at('20:30', '2')]), { from: 8, to: 23 });
});

test('spanOf cuts a class at the end of its first day', () => {
  assert.deepEqual(schedule.spanOf(at('23:00', '2')), { from: 23, to: 24 });
  assert.deepEqual(schedule.axisOf([at('23:00', '2')]), { from: 8, to: 24 });
});

test('spanOf reads Argentine hours and rounds the end to the minute', () => {
  assert.deepEqual(schedule.spanOf(at('20:00', '1')), { from: 20, to: 21 });
  assert.deepEqual(schedule.axisOf([at('20:50', '1.17')]), {
    from: 8,
    to: 22,
  });
});

test('mondayOf gives the Monday of the week', () => {
  assert.equal(schedule.mondayOf('2026-12-21'), '2026-12-21');
  assert.equal(schedule.mondayOf('2026-12-24'), '2026-12-21');
  assert.equal(schedule.mondayOf('2027-01-01'), '2026-12-28');
  assert.equal(schedule.mondayOf('2027-01-03'), '2026-12-28');
});

test('weekText gives the days of a week, with the months and the year', () => {
  const year = (n: number) =>
    n === Number(isoDay().slice(0, 4)) ? '' : ` ${n}`;
  assert.equal(
    schedule.weekText('2029-03-05'),
    `5 al 11 de marzo${year(2029)}`,
  );
  assert.equal(
    schedule.weekText('2029-04-30'),
    `30 de abril${year(2029)} al 6 de mayo${year(2029)}`,
  );
  assert.equal(
    schedule.weekText('2029-12-31'),
    `31 de diciembre${year(2029)} al 6 de enero${year(2030)}`,
  );
});

test('weekTotals counts the debt of the students that owe hours', () => {
  const student = (id: string, debtHours: string, debtAmount: string) => ({
    id,
    debtHours,
    debtAmount,
  });
  const rows = [
    {
      hours: '1.50',
      students: [
        student('A', '2.00', '475000.00'),
        student('B', '0.00', '0.00'),
      ],
    },
    {
      hours: '2.00',
      students: [student('C', '0.01', '0.00'), student('A', '1.00', '1000.50')],
    },
  ];
  assert.deepEqual(schedule.weekTotals(rows), {
    classes: 2,
    hours: 3.5,
    debt: 476000.5,
    hasDebt: true,
  });
  assert.deepEqual(schedule.weekTotals(rows, 'C'), {
    classes: 2,
    hours: 3.5,
    debt: 0,
    hasDebt: true,
  });
  assert.deepEqual(schedule.weekTotals(rows, 'B'), {
    classes: 2,
    hours: 3.5,
    debt: 0,
    hasDebt: false,
  });
  assert.deepEqual(schedule.weekTotals([]), {
    classes: 0,
    hours: 0,
    debt: 0,
    hasDebt: false,
  });
});
