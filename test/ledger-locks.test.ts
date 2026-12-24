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

const connect = () =>
  new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
  });

/** Waits until this many sessions wait for a lock. */
async function waitForLocks(db: Kysely<Database>, count: number) {
  for (let waiting = 0, tries = 0; waiting < count; tries++) {
    assert.ok(tries < 200, 'the writes do not wait for the lock');
    await setTimeout(20);
    const { rows } = await sql`
      select 1 from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
    `.execute(db);
    waiting = rows.length;
  }
}

/**
 * Calls the write two times while a student row and the teacher row are held,
 * so the two always overlap. With a refusal, exactly one write must be refused
 * with it. With `null`, both must pass. Returns the account of the student
 * after them.
 */
async function overlap(
  hours: string | undefined,
  refusal: RegExp | null,
  prepare: (
    ledgerActions: Awaited<ReturnType<typeof ledger>>,
    studentId: string,
  ) => Promise<() => Promise<unknown>>,
) {
  const db = connect();
  try {
    await migrate(db);
    const actions = await ledger(db);
    const ana = await actions.addStudent(hours);
    const write = await prepare(actions, ana);

    /**
     * Holds the student row and the teacher row until both writes wait. A
     * teacher payment, a class with no students and a teacher delete wait for
     * the teacher row, and the other writes for the student row.
     */
    const holder = await db.startTransaction().execute();
    await holder
      .selectFrom('student')
      .select('id')
      .where('id', '=', ana)
      .forUpdate()
      .execute();
    await holder
      .selectFrom('teacher')
      .select('id')
      .where('id', '=', actions.facts.teacherId)
      .forUpdate()
      .execute();
    const results = Promise.allSettled([write(), write()]);
    try {
      await waitForLocks(db, 2);
    } finally {
      await holder.rollback().execute();
    }

    const refused = (await results).filter((r) => r.status === 'rejected');
    if (refusal) {
      assert.equal(refused.length, 1);
      assert.match(String(refused[0]!.reason), refusal);
    } else assert.deepEqual(refused, []);
    return await actions.account(ana);
  } finally {
    await db.destroy();
  }
}

test(
  '1b: two classes at once cannot spend the same hours',
  { skip },
  async () => {
    const account = await overlap(
      '3',
      /Falta el precio de la deuda/,
      async ({ attend }, ana) =>
        () =>
          attend(ana, '3'),
    );
    assert.deepEqual(account, [0, 0, 0]);
  },
);

test('two deletes of one class at once delete it once', { skip }, async () => {
  const account = await overlap(
    '3',
    /La clase no existe/,
    async ({ api, attend }, ana) => {
      const { id } = await attend(ana, '5', '1000');
      return () => api.classSessions.delete({ id });
    },
  );
  assert.deepEqual(account, [3, 0, 0]);
});

test(
  'two edits of one class at once charge the hour once',
  { skip },
  async () => {
    const account = await overlap('2', null, async ({ attend, edit }, ana) => {
      const { id } = await attend(ana, '2');
      return () => edit(id, '3', [{ studentId: ana, rate: '1000' }]);
    });
    assert.deepEqual(account, [0, 1, 1000]);
  },
);

test('two debt payments at once give one payment', { skip }, async () => {
  const account = await overlap(
    '3',
    /no tiene deudas/,
    async ({ attend, payDebt }, ana) => {
      await attend(ana, '5', '1000');
      return () => payDebt(ana);
    },
  );
  assert.deepEqual(account, [0, 0, 0]);
});

test('two undos of one payment at once undo it once', { skip }, async () => {
  const account = await overlap(
    '1',
    /El pago no existe/,
    async ({ api, addRate, pay }, ana) => {
      const hourRateId = await addRate('STUDENT', '100');
      const { id } = await pay(ana, { hourRateId, hours: '10' });
      return () => api.payments.undo({ id });
    },
  );
  assert.deepEqual(account, [1, 0, 0]);
});

test(
  'two teacher payments of one class at once pay it once',
  { skip },
  async () => {
    const account = await overlap(
      '3',
      /ya pagada/,
      async ({ api, facts, attend }, ana) => {
        const { id } = await attend(ana, '3');
        return () =>
          api.teacherPayments.create({
            teacherId: facts.teacherId,
            classSessionIds: [id],
            date: facts.date,
            paymentMethod: 'CASH',
          });
      },
    );
    assert.deepEqual(account, [0, 0, 0]);
  },
);

test('a delete waits for a payment of the same student', { skip }, async () => {
  const account = await overlap(
    undefined,
    null,
    async ({ api, pay, addRate }, ana) => {
      const hourRateId = await addRate('STUDENT', '100');
      /** The payment starts first and gets the lock. */
      const writes = [
        () => pay(ana, { hourRateId, hours: '2' }),
        async () => {
          await setTimeout(200);
          await api.students.delete({ id: ana });
        },
      ];
      return () => writes.shift()!();
    },
  );
  assert.deepEqual(account, [2, 0, 0]);
});

test(
  'a teacher delete waits for a class of the same teacher',
  { skip },
  async () => {
    const account = await overlap(undefined, null, async ({ api, facts }) => {
      /** The class starts first and gets the lock. */
      const writes = [
        () => api.classSessions.create({ ...facts, hours: '1', students: [] }),
        async () => {
          await setTimeout(200);
          await api.teachers.delete({ id: facts.teacherId });
          const teacher = await api.teachers.single({ id: facts.teacherId });
          assert.equal(teacher.isActive, false);
        },
      ];
      return () => writes.shift()!();
    });
    assert.deepEqual(account, [0, 0, 0]);
  },
);

test(
  'a rate delete waits for a class that uses the rate',
  { skip },
  async () => {
    const db = connect();
    try {
      await migrate(db);
      const { api, facts } = await ledger(db);
      const holder = await db.startTransaction().execute();
      await holder
        .insertInto('class_session')
        .values({
          date: facts.date,
          hours: '1',
          teacher_id: facts.teacherId,
          teacher_rate_id: facts.teacherRateId,
          teacher_rate: '500',
        })
        .execute();
      const result = Promise.allSettled([
        api.rates.deleteHourRate({ id: facts.teacherRateId }),
      ]);
      try {
        await waitForLocks(db, 1);
      } finally {
        await holder.commit().execute();
      }
      const [settled] = await result;
      assert.equal(
        settled.status,
        'fulfilled',
        String((settled as PromiseRejectedResult).reason),
      );
      const rate = await api.rates.hourRate({ id: facts.teacherRateId });
      assert.equal(rate.isActive, false);
    } finally {
      await db.destroy();
    }
  },
);
