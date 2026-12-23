import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { migrate } from '../scripts/migrate.ts';
import type { Database } from '../src/server/db/schema.ts';
import { ledger } from './ledger-fixtures.ts';

/** PGlite has one connection, so only a real server can show a missing lock. */
const connectionString = process.env.TEST_DATABASE_URL;
const skip = !connectionString && 'TEST_DATABASE_URL is not set';

test(
  '1b: two classes at once cannot spend the same hours',
  { skip },
  async () => {
    const db = new Kysely<Database>({
      dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
    });
    try {
      await migrate(db);
      const { addStudent, attend, account } = await ledger(db);
      const ana = await addStudent('3');

      /** Holds the row until both writes wait for it, so they always overlap. */
      const holder = await db.startTransaction().execute();
      await holder
        .selectFrom('student')
        .select('id')
        .where('id', '=', ana)
        .forUpdate()
        .execute();
      const writes = Promise.allSettled([attend(ana, '3'), attend(ana, '3')]);
      try {
        for (let waiting = 0, tries = 0; waiting < 2; tries++) {
          assert.ok(tries < 200, 'the two writes do not wait for the lock');
          await setTimeout(20);
          const { rows } = await sql`
          select 1 from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'
        `.execute(db);
          waiting = rows.length;
        }
      } finally {
        await holder.rollback().execute();
      }

      const results = await writes;
      const refused = results.filter((result) => result.status === 'rejected');
      assert.equal(refused.length, 1);
      assert.match(String(refused[0]!.reason), /Falta el precio de la deuda/);
      assert.deepEqual(await account(ana), [0, 0, 0]);
    } finally {
      await db.destroy();
    }
  },
);
