import {
  expressionBuilder,
  sql,
  type RawBuilder,
  type SelectQueryBuilder,
} from 'kysely';
import { jsonArrayFrom } from 'kysely/helpers/postgres';
import { z } from 'zod';
import type { Database } from '../db/schema.ts';
import { words } from '../../format.ts';
import type { month } from '../../month.ts';

export const PAGE_SIZE = 15;

export const searchText = z.string().trim().default('');

export const cursor = z.int().min(1).default(1);

/** Reads one row more than the page, to know if there is a next one. */
export async function readPage<DB, TB extends keyof DB, O>(
  select: SelectQueryBuilder<DB, TB, O>,
  page: number,
) {
  const rows = await select
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE)
    .execute();
  return {
    rows: rows.slice(0, PAGE_SIZE),
    nextCursor: rows.length > PAGE_SIZE ? page + 1 : null,
  };
}

const zone = sql.lit('America/Argentina/Buenos_Aires');

/** True for an instant in the month, in Argentine time. */
export const inMonth = (column: string, value: z.infer<typeof month>) => {
  const start = sql`${`${value}-01`}::timestamp`;
  return sql<boolean>`${sql.ref(column)} >= ${start} at time zone ${zone}
    and ${sql.ref(column)} < (${start} + interval '1 month') at time zone ${zone}`;
};

/** The end of a class. The query must have the table `class_session`. */
export const classEnd = sql<Date>`class_session.date
  + class_session.hours * interval '1 hour'`;

/**
 * True for a class that has ended. A running class is a coming one. The query
 * must have the table `class_session`.
 */
export const isGiven = sql<boolean>`${classEnd} <= now()`;

/**
 * True for a class that started before this month, in Argentine time. The query
 * must have the table `class_session`.
 */
export const isBeforeThisMonth = sql<boolean>`class_session.date
  < date_trunc('month', now() at time zone ${zone}) at time zone ${zone}`;

/**
 * True for a class that starts after today, in Argentine time. The query must
 * have the table `class_session`.
 */
export const isAfterToday = sql<boolean>`class_session.date
  >= (date_trunc('day', now() at time zone ${zone}) + interval '1 day') at time zone ${zone}`;

/**
 * The day a class starts, in Argentine time. The query must have the table
 * `class_session`.
 */
export const classDay = sql`date_trunc('day', class_session.date at time zone ${zone})`;

/**
 * What a debt costs, rounded. The query must have the table `student_debt`.
 */
export const debtAmount = sql<string>`round(student_debt.hours * student_debt.rate, 2)`;

/**
 * True for a payment that paid a debt. The query must have the table
 * `payment`.
 */
export const isDebtPayment = sql<boolean>`exists (
  select 1 from student_debt where student_debt.payment_id = payment.id
)`;

/**
 * How many classes a teacher payment paid. The query must have the table
 * `teacher_payment`.
 */
export const paidClassCount = sql<number>`(
  select count(*)::int from class_session
  where class_session.teacher_payment_id = teacher_payment.id
)`;

/** The text with no accents, in lowercase. */
export const plain = (text: RawBuilder<unknown>) =>
  sql`lower(regexp_replace(
  normalize(${text}, NFD), '[\u0300-\u036f]', '', 'g'))`;

const plainName = plain(sql`name || ' ' || last_name`);

/**
 * Matches when every typed word is in the full name, in any order, with no
 * regard to accents or case. It reads `name` and `last_name` without a table,
 * so the query must have one table of people.
 */
export const nameContains = (query: string) => {
  const conditions = words(query).map((word) => {
    const pattern = `%${word.replace(/[\\%_]/g, '\\$&')}%`;
    return sql`${plainName} like ${pattern}`;
  });
  return sql<boolean>`(${sql.join(conditions, sql` and `)})`;
};

const studentsOfClass = expressionBuilder<Database, 'class_session'>()
  .selectFrom('class_session_student')
  .innerJoin('student', 'student.id', 'class_session_student.student_id')
  .select(['student.id', 'student.name', 'student.last_name as lastName'])
  .whereRef('class_session_student.class_session_id', '=', 'class_session.id')
  .orderBy(plain(sql`student.last_name`))
  .orderBy(plain(sql`student.name`))
  .orderBy('student.id');

/**
 * The students of a class, by surname. The query must have the table
 * `class_session`.
 */
export const classStudents = jsonArrayFrom(studentsOfClass);

/**
 * The students of a class, each with the unpaid debt of the class, as decimal
 * strings. The query must have the table `class_session`.
 */
export const classStudentsWithDebt = jsonArrayFrom(
  studentsOfClass
    .leftJoin('student_debt', (join) =>
      join
        .onRef('student_debt.class_session_id', '=', 'class_session.id')
        .onRef('student_debt.student_id', '=', 'student.id')
        .on('student_debt.payment_id', 'is', null),
    )
    .select([
      sql<string>`coalesce(student_debt.hours, 0.00)::text`.as('debtHours'),
      sql<string>`coalesce(${debtAmount}, 0.00)::text`.as('debtAmount'),
    ]),
);
