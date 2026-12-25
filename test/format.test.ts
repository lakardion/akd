import assert from 'node:assert/strict';
import { test } from 'node:test';

/** The module is loaded in Tokyo, so a formatter with no zone shows up. */
process.env.TZ = 'Asia/Tokyo';
const format = await import('../src/format.ts');

const zones = [
  ['Asia/Tokyo', -540],
  ['America/Argentina/Buenos_Aires', 180],
] as const;
const nbsp = '\u00a0';

/** Runs the check in each zone, with the clock at `now`. */
function inZones(
  name: string,
  check: () => void,
  now = '2026-12-24T12:00:00Z',
) {
  for (const [zone, offset] of zones)
    test(`${name} (${zone})`, (t) => {
      process.env.TZ = zone;
      assert.equal(new Date().getTimezoneOffset(), offset);
      t.mock.timers.enable({ apis: ['Date'], now: new Date(now) });
      check();
    });
}

inZones('weekdayName gives the day of Argentina', () => {
  assert.equal(
    format.weekdayName(new Date('2026-12-24T02:30:00Z')),
    'miércoles',
  );
});

inZones('ageText counts the days of Argentina', () => {
  assert.equal(
    format.ageText(new Date('2026-10-29T15:00:00Z')),
    'hace 56 días',
  );
  assert.equal(format.ageText(new Date('2026-12-24T02:30:00Z')), 'hace 1 día');
  assert.equal(format.ageText(new Date('2026-12-24T11:00:00Z')), undefined);
  assert.equal(
    format.ageText(new Date('2026-12-24T13:00:00Z')),
    'clase futura',
  );
});

inZones('money and hours use Argentine numbers', () => {
  assert.equal(format.money(0), `$${nbsp}0,00`);
  assert.equal(format.money('1000'), `$${nbsp}1.000,00`);
  assert.equal(format.money(108600.5), `$${nbsp}108.600,50`);
  assert.equal(format.moneyText(1000), `$${nbsp}1.000`);
  assert.equal(
    format.moneyText(100.1 + 200.2 + 300.3 + 400.4),
    `$${nbsp}1.001`,
  );
  assert.equal(format.moneyText('108600.5'), `$${nbsp}108.600,50`);
  assert.equal(format.hours(38), `38,00${nbsp}h`);
  assert.equal(format.hours('1.25'), `1,25${nbsp}h`);
  assert.equal(format.hoursText(38), `38${nbsp}h`);
  assert.equal(format.hoursText('1.5'), `1,5${nbsp}h`);
});

inZones('a day is read in Argentine time', () => {
  const date = new Date('2026-12-24T02:30:00Z');
  assert.equal(format.isoDay(date), '2026-12-23');
  assert.equal(format.day(date), `mié${nbsp}23/12`);
  assert.equal(format.isoDay(), '2026-12-24');
});

inZones(
  'the year shows only when it is not this year in Argentina',
  () => {
    assert.equal(format.thisMonth(), '2026-12');
    assert.equal(
      format.day(new Date('2026-06-04T15:00:00Z')),
      `jue${nbsp}04/06`,
    );
    assert.equal(
      format.day(new Date('2027-06-03T15:00:00Z')),
      `jue${nbsp}03/06/2027`,
    );
  },
  '2027-01-01T02:59:00Z',
);

inZones('an instant is in Argentine time', () => {
  assert.equal(
    format.instant('2026-12-24', '08:00').toISOString(),
    '2026-12-24T11:00:00.000Z',
  );
  assert.equal(
    format.instant('2026-12-24').toISOString(),
    '2026-12-24T03:00:00.000Z',
  );
});

inZones('times rounds the end to the minute', () => {
  const at = (time: string) => format.instant('2026-12-24', time);
  assert.equal(format.times(at('08:00'), '1.5'), `08:00${nbsp}a${nbsp}09:30`);
  assert.equal(format.times(at('23:00'), 2), `23:00${nbsp}a${nbsp}01:00`);
  assert.equal(format.times(at('08:00'), 1.16), `08:00${nbsp}a${nbsp}09:10`);
});

inZones('a day text and an hour text follow the day and the clock', () => {
  assert.equal(format.dayText('2026-03-05'), 'jueves 5 de marzo');
  assert.equal(format.dayText('2025-03-01'), 'sábado 1 de marzo 2025');
  assert.equal(format.hourText(8), '08:00');
  assert.equal(format.hourText(8.5), '08:30');
  assert.equal(format.hourText(23.5), '23:30');
});

inZones('a month name and a month move follow the year', () => {
  assert.equal(format.monthName('2026-12'), 'diciembre');
  assert.equal(format.monthName('2025-03'), 'marzo 2025');
  assert.equal(format.addMonths('2026-12', 1), '2027-01');
  assert.equal(format.addMonths('2027-01', -1), '2026-12');
  assert.equal(format.addMonths('2026-05', 0), '2026-05');
  assert.equal(format.addMonths('2026-05', 24), '2028-05');
});

inZones('a name has the last name first and matches with no accents', () => {
  assert.equal(
    format.fullName({ name: 'Abril', lastName: 'Acuña' }),
    'Acuña Abril',
  );
  for (const query of ['acuna', 'abril acuna', 'ACUÑA', ' ', ''])
    assert.ok(format.matches('Acuña Abril', query), query);
  assert.ok(format.matches('Acun\u0303a Abril', 'acuna'));
  assert.ok(format.matches('', ''));
  assert.ok(!format.matches('Acuña Abril', 'acuna juan'));
});

inZones('classesText has a singular', () => {
  assert.equal(format.classesText(1), '1 clase');
  assert.equal(format.classesText(0), '0 clases');
  assert.equal(format.studentsText(1), '1 alumno');
  assert.equal(format.studentsText(3), '3 alumnos');
  assert.equal(format.teachersText(1), '1 profesor');
  assert.equal(format.teachersText(3), '3 profesores');
});

inZones('classState rounds the end of a class to the minute', () => {
  const start = new Date('2026-12-24T11:00:00Z');
  assert.equal(format.classState(start, 1), 'Dada');
  assert.equal(
    format.classState(new Date('2026-12-24T11:30:00Z'), 1),
    'En curso',
  );
  assert.equal(
    format.classState(new Date('2026-12-24T12:00:00Z'), 1),
    'En curso',
  );
  assert.equal(
    format.classState(new Date('2026-12-24T12:00:01Z'), 1),
    'Por dar',
  );
  assert.equal(
    format.classState(new Date('2026-12-24T11:00:00Z'), 1.01),
    'En curso',
  );
  assert.equal(format.classState(new Date('2026-12-24T10:59:00Z'), 1), 'Dada');
});

inZones('classProgress goes from 0 to 1 over the class', () => {
  const progress = (start: string, length: number) =>
    format.classProgress(new Date(start), length);
  assert.equal(progress('2026-12-24T12:30:00Z', 1), 0);
  assert.equal(progress('2026-12-24T11:00:00Z', 2), 0.5);
  assert.equal(progress('2026-12-24T09:00:00Z', 1), 1);
});

/** In Argentina it is still the 23rd, 23:30. In Tokyo it is already the 24th. */
inZones(
  'nearDay names yesterday, today and tomorrow in Argentine time',
  () => {
    const at = (iso: string) => format.nearDay(new Date(iso));
    assert.equal(at('2026-12-23T03:00:00Z'), 'Hoy');
    assert.equal(at('2026-12-24T02:59:59Z'), 'Hoy');
    assert.equal(at('2026-12-22T12:00:00Z'), 'Ayer');
    assert.equal(at('2026-12-24T12:00:00Z'), 'Mañana');
    assert.equal(at('2026-12-21T12:00:00Z'), undefined);
    assert.equal(at('2026-12-25T12:00:00Z'), undefined);
  },
  '2026-12-24T02:30:00Z',
);
