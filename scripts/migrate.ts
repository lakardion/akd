import { readFile, readdir } from 'node:fs/promises';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import type { Migration } from 'kysely/migration';
import { Pool } from 'pg';

const folder = new URL('../migrations/', import.meta.url);

/** Reads each `.sql` file as one migration, with the file name as its name. */
async function getMigrations() {
  const migrations: Record<string, Migration> = {};
  for (const file of await readdir(folder)) {
    if (!file.endsWith('.sql')) continue;
    const text = await readFile(new URL(file, folder), 'utf8');
    /**
     * PGlite takes one statement for each query.
     * ponytail: splits at each `;` that ends a line, so one inside a function body, a comment or a string needs a real splitter.
     */
    const statements = text.split(/;\s*$/m).filter((part) => part.trim());
    migrations[file.slice(0, -'.sql'.length)] = {
      async up(db) {
        for (const statement of statements)
          await sql.raw(statement).execute(db);
      },
    };
  }
  return migrations;
}

export async function migrate<DB>(db: Kysely<DB>): Promise<string[]> {
  const migrator = new Migrator({ db, provider: { getMigrations } });
  const { error, results = [] } = await migrator.migrateToLatest();
  if (error) throw error;
  return results.map((result) => result.migrationName);
}

if (import.meta.main) {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL is missing');
  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
  });
  try {
    const applied = await migrate(db);
    console.log(
      applied.length ? `applied: ${applied.join(', ')}` : 'up to date',
    );
  } finally {
    await db.destroy();
  }
}
