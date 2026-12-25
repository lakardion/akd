/**
 * Fills a local database with invented data: 60 students, 8 teachers, 13 weeks
 * of classes up to the base date and 2 weeks after it, payments, debts and
 * teacher payments. All people and amounts are invented.
 *
 * The README has the setup of the database. Run it from the root of the
 * repository:
 *
 *   export MIGRATION_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/akd
 *   pnpm migrate
 *   node scripts/seed-demo.ts            # an empty database
 *   node scripts/seed-demo.ts --reset    # deletes ALL the data first
 *   BASE_DATE=2026-12-24 node scripts/seed-demo.ts --reset
 *
 * `BASE_DATE` is "today", in Argentine time. Without it, the real today. One
 * base date always gives the same people, dates and amounts. Only the ids
 * differ. It refuses a server that is not on this computer.
 *
 * Every write of the ledger goes through the API of the app. The script keeps
 * its own count of hours, debts and pay, and stops if the API disagrees.
 */
import assert from 'node:assert/strict';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import type { Database } from '../src/server/db/schema.ts';
import { appRouter } from '../src/server/router/index.ts';

const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString) throw new Error('Set MIGRATION_DATABASE_URL.');
const { hostname, searchParams } = new URL(connectionString);
if (!['127.0.0.1', 'localhost'].includes(hostname) || searchParams.has('host'))
  throw new Error('This seed runs only on a local database.');

const DAY = 24 * 60 * 60 * 1000;
const PAST_DAYS = 13 * 7;
const COMING_DAYS = 14;

/** Argentina has no daylight saving time, so its offset is always -03:00. */
const at = (day: string, time = '00:00') => new Date(`${day}T${time}:00-03:00`);
const today =
  process.env.BASE_DATE ??
  new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** mulberry32: the same numbers on each run. */
let state = 20260;
const random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (max: number) => Math.floor(random() * max);
const pick = <T>(list: readonly T[]) => list[int(list.length)]!;

const firstNames =
  'Abril Bautista Camila Dante Emilia Facundo Guadalupe Hernán Irina Joaquín Karen Lautaro Malena Nahuel Oriana Pilar Ramiro Sol Tobías Zoe'.split(
    ' ',
  );
const lastNames =
  'Acuña Barrionuevo Cisneros Domecq Echagüe Figueredo Garmendia Hinojosa Iturbe Jofré Ledesma Montenegro Nievas Olmedo Paz Quintana Ríos Saldívar Toloza Uriburu'.split(
    ' ',
  );
const people = Array.from({ length: 60 }, (_, i) => ({
  name: firstNames[(i * 7) % 20]!,
  lastName: lastNames[(i + Math.floor(i / 20) * 3) % 20]!,
}));
/** Long names, one with no space to break at, and two people with one name. */
people[4] = {
  name: 'María de los Ángeles Guadalupe',
  lastName: 'Fernández Etcheverry de la Torre',
};
people[23] = {
  name: 'Maximiliano',
  lastName: 'Wolfeschlegelsteinhausenbergerdorff',
};
people[41] = { ...people[40]! };

const teacherPeople = [
  { name: 'Clara', lastName: 'Benavídez' },
  { name: 'Darío', lastName: 'Contreras' },
  { name: 'Elena', lastName: 'Duhalde' },
  { name: 'Francisco Javier', lastName: 'González Arrieta de Mendizábal' },
  { name: 'Inés', lastName: 'Lamadrid' },
  { name: 'Pablo', lastName: 'Miranda' },
  { name: 'Rocío', lastName: 'Sarmiento' },
  { name: 'Valentín', lastName: 'Zabala' },
];
/** Stopped 4 weeks ago, is owed money and becomes inactive. */
const FORMER_TEACHER = 6;
/** Has no class and no payment. */
const NEW_TEACHER = 7;
/** Missed the last monthly payment. */
const LATE_TEACHER = 3;

const studies = [
  ['Universidad Nacional del Litoral Norte', 'Ingeniería', 'Ing. Civil'],
  ['Universidad Nacional del Litoral Norte', 'Ciencias Exactas', 'Física'],
  ['Instituto Superior Almafuerte', 'Económicas', 'Contador Público'],
  ['Universidad de la Cuenca', 'Medicina', 'Medicina'],
  [null, null, null],
] as const;

type Student = {
  id: string;
  /** Pays before a class, pays its debts late, or does not pay any more. */
  habit: 'before' | 'late' | 'never';
  isInactive: boolean;
  balance: number;
  debtHours: number;
  debtAmount: number;
  debtSince?: string;
};
type Slot = {
  weekday: number;
  time: string;
  hours: number;
  teacher: number;
  rate: number;
  students: Student[];
};

const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
});
const api = appRouter.createCaller({ db, email: '', logoutUrl: '' });
const method = () => (random() < 0.6 ? ('TRANSFER' as const) : 'CASH');

async function seed() {
  if (process.argv.includes('--reset'))
    await sql`truncate student, teacher, hour_rate, hour_package, payment,
      teacher_payment, class_session, class_session_student, student_debt`.execute(
      db,
    );
  const old = await db.selectFrom('student').select('id').executeTakeFirst();
  if (old) throw new Error('The database has data. Use --reset to delete it.');

  const addRate = async (
    type: 'TEACHER' | 'STUDENT',
    description: string,
    rate: number,
  ) => ({
    ...(await api.rates.createHourRate({
      type,
      description,
      rate: String(rate),
    })),
    rate,
  });
  const teacherRates = [
    await addRate('TEACHER', 'Secundario', 5200),
    await addRate('TEACHER', 'Universitario', 7400),
    await addRate('TEACHER', 'Final o recuperatorio', 9100.5),
    await addRate('TEACHER', 'Secundario 2025', 4300),
  ];
  const studentRates = [
    await addRate('STUDENT', 'Secundario', 12500),
    await addRate('STUDENT', 'Universitario', 16800),
    await addRate('STUDENT', 'Final o recuperatorio', 21350.5),
    await addRate('STUDENT', 'Clase de prueba (sin cargo)', 0),
  ];
  const packages: { id: string; packHours: number }[] = [];
  for (const [description, packHours, totalValue] of [
    ['Paquete mensual', 8, 92000],
    ['Paquete intensivo', 16, 172000],
    ['Paquete de verano para rendir en febrero y marzo', 24, 246500],
  ] as const)
    packages.push({
      ...(await api.rates.createHourPackage({
        description,
        packHours: String(packHours),
        totalValue: String(totalValue),
      })),
      packHours,
    });

  const teachers: { id: string; owed: number }[] = [];
  for (const person of teacherPeople)
    teachers.push({ ...(await api.teachers.create(person)), owed: 0 });

  const students: Student[] = [];
  for (const [i, person] of people.entries()) {
    const [university, faculty, course] = studies[i % 5]!;
    const { id } = await api.students.create({
      ...person,
      university,
      faculty,
      course,
    });
    students.push({
      id,
      habit: i % 6 === 1 ? 'never' : i % 4 === 2 ? 'late' : 'before',
      isInactive: i % 10 === 7,
      balance: 0,
      debtHours: 0,
      debtAmount: 0,
    });
  }
  /** The last three students are new: no class and no payment. */
  const regulars = students.slice(0, -3);

  const slots: Slot[] = [];
  let next = 0;
  for (let teacher = 0; teacher < NEW_TEACHER; teacher++)
    for (let i = 0; i < 6; i++) {
      const size = pick([1, 1, 1, 2, 2, 3, 4]);
      const rate = int(3);
      slots.push({
        weekday: 1 + ((i + teacher) % 6),
        time: pick(['09:00', '10:30', '15:00', '16:00', '17:30', '19:00']),
        hours: pick([1, 1, 1.5, 2, 2]),
        teacher,
        rate,
        students: Array.from(
          { length: size },
          () => regulars[(next++ * 11) % regulars.length]!,
        ),
      });
    }
  /** Two classes of one teacher at the same time: the app allows it. */
  slots.push({ ...slots[0]!, hours: 1, students: [regulars[8]!] });

  async function buyHours(student: Student, day: string, needed: number) {
    const purchase = { studentId: student.id, date: at(day) };
    if (random() < 0.6) {
      const pack = packages[needed > 8 || random() < 0.3 ? int(2) + 1 : 0]!;
      await api.payments.create({
        ...purchase,
        paymentMethod: method(),
        purchase: { hourPackageId: pack.id },
      });
      student.balance += pack.packHours;
    } else {
      const hours = Math.ceil(needed) + int(6);
      await api.payments.create({
        ...purchase,
        paymentMethod: method(),
        purchase: { hourRateId: pick(studentRates).id, hours: String(hours) },
      });
      student.balance += hours;
    }
  }

  async function payDebt(student: Student, day: string) {
    await api.payments.payDebtTotal({
      studentId: student.id,
      date: at(day),
      paymentMethod: method(),
    });
    Object.assign(student, {
      debtHours: 0,
      debtAmount: 0,
      debtSince: undefined,
    });
  }

  async function addClass(
    day: string,
    slot: Omit<Slot, 'weekday'>,
    rate = slot.rate,
  ) {
    const isComing = day > today;
    const attending = [];
    for (const student of new Set(slot.students)) {
      /** The inactive students stopped 5 weeks ago. */
      if (student.isInactive && day > addDays(today, -35)) continue;
      const short = slot.hours - student.balance;
      /** The ones who never pay stopped paying 8 weeks ago. */
      const paysFirst =
        student.habit === 'before' ||
        (student.habit === 'never' && day < addDays(today, -56));
      if (short > 0 && paysFirst && !isComing)
        await buyHours(student, day, short);
      const missing = Math.max(0, slot.hours - student.balance);
      if (isComing && missing > 0 && student.habit !== 'never') continue;
      if (missing > 0) {
        const debtRate = studentRates[slot.rate]!.rate;
        student.debtHours += missing;
        student.debtAmount += Math.round(missing * debtRate * 100) / 100;
        student.debtSince ??= day;
        attending.push({ studentId: student.id, rate: String(debtRate) });
      } else attending.push({ studentId: student.id });
      student.balance -= slot.hours - missing;
    }
    if (slot.students.length && !attending.length) return;
    const teacher = teachers[slot.teacher]!;
    await api.classSessions.create({
      date: at(day, slot.time),
      hours: String(slot.hours),
      teacherId: teacher.id,
      teacherRateId: teacherRates[rate]!.id,
      students: attending,
    });
    teacher.owed += slot.hours * attending.length * teacherRates[rate]!.rate;
  }

  const firstDay = addDays(today, -PAST_DAYS);
  for (let i = 0; i <= PAST_DAYS + COMING_DAYS; i++) {
    const day = addDays(firstDay, i);
    const isPast = day <= today;

    /** On day 5 the teachers are paid for the months before. */
    if (isPast && day.endsWith('-05'))
      for (const [index, teacher] of teachers.entries()) {
        if (index === LATE_TEACHER && day > addDays(today, -35)) continue;
        if (index === FORMER_TEACHER && day > addDays(today, -28)) continue;
        const monthStart = at(`${day.slice(0, 7)}-01`);
        const unpaid = await api.classSessions.unpaid({
          teacherId: teacher.id,
        });
        const due = unpaid.filter((row) => row.date < monthStart);
        if (!due.length) continue;
        await api.teacherPayments.create({
          teacherId: teacher.id,
          classSessionIds: due.map((row) => row.id),
          date: at(day),
          paymentMethod: method(),
        });
        teacher.owed -= due.reduce((sum, row) => sum + Number(row.total), 0);
      }

    /** Late payers clear their debt after about 3 weeks. */
    if (isPast)
      for (const student of students)
        if (
          student.habit === 'late' &&
          student.debtSince &&
          student.debtSince <= addDays(day, -20)
        ) {
          await payDebt(student, day);
          await buyHours(student, day, 4);
        }

    for (const slot of slots) {
      if (slot.weekday !== weekday(day)) continue;
      if (slot.teacher === FORMER_TEACHER && day > addDays(today, -28))
        continue;
      if (random() < 0.08) continue;
      await addClass(day, slot, i < 21 && slot.rate === 0 ? 3 : slot.rate);
    }
    /** Today has classes on any weekday, some at the same time. */
    if (day === today)
      for (const [teacher, time, hours, first, size] of [
        [0, '08:00', 1, 0, 1],
        [1, '10:00', 2, 3, 3],
        [2, '10:00', 1.5, 9, 1],
        [4, '11:00', 1, 12, 2],
        [1, '18:00', 1, 15, 1],
        [2, '18:30', 2, 18, 4],
        [5, '18:30', 1.5, 24, 1],
        [0, '20:00', 1, 30, 2],
      ] as const)
        await addClass(day, {
          teacher,
          time,
          hours,
          rate: teacher % 3,
          students: regulars.slice(first, first + size),
        });
    /** A class that nobody joined yet. */
    if (day === addDays(today, 3))
      await addClass(day, {
        teacher: 0,
        time: '09:30',
        hours: 1,
        rate: 1,
        students: [],
      });
  }

  await api.rates.deleteHourRate({ id: teacherRates[3]!.id });
  await api.teachers.active({
    id: teachers[FORMER_TEACHER]!.id,
    isActive: false,
  });
  for (const { id, isInactive } of students)
    if (isInactive) await api.students.active({ id, isActive: false });

  /** The API must agree with the own count of this script. */
  const inCents = (amount: number | string) => Math.round(Number(amount) * 100);
  for (const student of students) {
    const saved = await api.students.single({ id: student.id });
    for (const key of ['balance', 'debtHours', 'debtAmount'] as const)
      assert.equal(inCents(saved[key]), inCents(student[key]), key);
    assert.ok(Number(saved.balance) >= 0);
  }
  for (const teacher of teachers) {
    const { givenAmount, comingAmount } = await api.teachers.single({
      id: teacher.id,
    });
    assert.equal(
      inCents(givenAmount) + inCents(comingAmount),
      inCents(teacher.owed),
      'owed',
    );
  }

  const counts: Record<string, number> = {};
  for (const table of [
    'student',
    'teacher',
    'hour_rate',
    'hour_package',
    'class_session',
    'class_session_student',
    'payment',
    'student_debt',
    'teacher_payment',
  ] as const)
    counts[table] = Number(
      (
        await db
          .selectFrom(table)
          .select(sql<string>`count(*)`.as('count'))
          .executeTakeFirstOrThrow()
      ).count,
    );
  console.log(`base date ${today}`);
  console.table(counts);
  console.log('students with a debt:', (await api.analytics.debtors()).length);
  console.log(
    'coming classes:',
    (await api.analytics.upcomingClasses()).length,
  );
}

try {
  await seed();
} finally {
  await db.destroy();
}
