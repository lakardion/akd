import { sql } from 'kysely';
import { z } from 'zod';

export const PAGE_SIZE = 15;

/** A month as `yyyy-MM`. */
export const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);

/** True for an instant in the month, in Argentine time. */
export const inMonth = (column: string, value: z.infer<typeof month>) => {
  const start = sql`${`${value}-01`}::timestamp`;
  const zone = sql.lit('America/Argentina/Buenos_Aires');
  return sql<boolean>`${sql.ref(column)} >= ${start} at time zone ${zone}
    and ${sql.ref(column)} < (${start} + interval '1 month') at time zone ${zone}`;
};

/**
 * Matches a part of the name or of the last name and ignores case. It reads
 * `name` and `last_name` without a table, so the query must have one table of
 * people.
 */
export const nameContains = (query: string) => {
  const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
  return sql<boolean>`(name ilike ${pattern} or last_name ilike ${pattern})`;
};
