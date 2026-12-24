import { PGlite, types } from '@electric-sql/pglite';
import { Kysely, PGliteDialect } from 'kysely';
import { migrate } from '../scripts/migrate.ts';
import type { Database } from '../src/server/db/schema.ts';

/** An empty in-memory database. The caller destroys it. */
export function emptyDb(): Kysely<Database> {
  /** `pg` returns int8 as a string, so PGlite does the same. */
  const pglite = new PGlite({ parsers: { [types.INT8]: String } });
  return new Kysely({ dialect: new PGliteDialect({ pglite }) });
}

/** A migrated in-memory database. The caller destroys it. */
export async function testDb(): Promise<Kysely<Database>> {
  const db = emptyDb();
  await migrate(db);
  return db;
}
