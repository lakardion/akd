import { sql, type SelectQueryBuilder } from 'kysely';
import { z } from 'zod';
import { words } from '../../format.ts';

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

/** A month as `yyyy-MM`. */
export const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);

/** True for an instant in the month, in Argentine time. */
export const inMonth = (column: string, value: z.infer<typeof month>) => {
  const start = sql`${`${value}-01`}::timestamp`;
  const zone = sql.lit('America/Argentina/Buenos_Aires');
  return sql<boolean>`${sql.ref(column)} >= ${start} at time zone ${zone}
    and ${sql.ref(column)} < (${start} + interval '1 month') at time zone ${zone}`;
};

/** The full name with no accents, in lowercase. */
const plainName = sql`lower(regexp_replace(
  normalize(name || ' ' || last_name, NFD), '[\u0300-\u036f]', '', 'g'))`;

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
